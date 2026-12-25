"""An island in a lake, no larger than a village green, is seen from the shore across, with its church and the hills behind it in the water.

Whoever types in Bled's island is put before the church's door, and from there it is any lake: what one came for is under one's feet."""

from __future__ import annotations

import math

import numpy as np

from . import nd as ndimage, sight

LARGE, SMALL = 4e4, 150.0  # square metres of land that count as an islet
AROUND = 60.0  # metres of water it has on most sides
MEANT = 380.0  # metres from a pin that was set in a lake to the islet in it
EYE = 1.65


def of(w, r: int = 0) -> np.ndarray | None:
    """The land that the place asked for stands on, or that lies in the lake it was set in, as a mask of ring `r`, where that is an islet; else None."""
    wet = (w.data.get("wet") or {}).get(r)
    if wet is None:
        return None
    g, dry = w.grids[r], ~np.asarray(wet, bool)
    lab, n = ndimage.label(ndimage.binary_opening(dry, iterations=max(1, int(2 / g.cell))))  # (a footbridge does not make it a cape)
    X, Z = g.centres()
    off, size = np.hypot(X, Z), np.bincount(lab.ravel()) * g.cell**2
    fits = (size > SMALL) & (size < LARGE)
    here = (off < 40) & (lab > 0)
    if not here.any():  # a pin in the middle of a lake, as for its name: its islet is what it is known for
        here = (off < MEANT) & (lab > 0) & fits[lab]
        if not here.any():
            return None
    own = lab == lab[here][int(off[here].argmin())]
    if not SMALL < own.sum() * g.cell**2 < LARGE or own[[0, -1]].any() or own[:, [0, -1]].any():
        return None
    far = ndimage.distance_transform_edt(~own) * g.cell
    belt = (far > 4) & (far < AROUND)
    return own if wet[belt].mean() > .72 else None


def _name(w, own: np.ndarray, r: int) -> str:
    """What it is called: the land itself, or what stands on it."""
    g, best = w.grids[r], (9, "The island")
    kinds = {"islet": 0, "island": 0, "church": 1, "castle": 1, "monastery": 1, "monument": 2}
    for kind in ("land", "building", "land_use", "place"):
        for f in w.data["near"].get(kind, []):
            if f.name and f.geom.area < 2 * LARGE:
                c = f.geom.representative_point()
                if g.contains(np.array([c.x]), np.array([c.y]))[0] and g.sample(own.astype(np.float32), np.array([c.x]), np.array([c.y]))[0] > .5:
                    best = min(best, (kinds.get(f.props.get("class") or f.props.get("basic_category"), 5), f.name))
    return best[1]


def _behind_leaves(T: np.ndarray, e: np.ndarray, az: np.ndarray, up: np.ndarray, reach: float = 220.0) -> np.ndarray:
    """Which of the looks `az`, `up` (degrees) from `e` end in the crown or the trunk of a tree close by. The heights know a tree by one cell over its trunk, and of its crown nothing."""
    out = np.zeros(len(az), bool)
    if not len(T):
        return out
    d = np.hypot(T[:, 0] - e[0], T[:, 2] - e[2])
    T, d = (v[(d > .5) & (d < reach)] for v in (T, d))
    at, half = np.degrees(np.arctan2(T[:, 0] - e[0], e[2] - T[:, 2])), np.degrees(np.arctan2(.9 * T[:, 4], d))
    low, high = (np.degrees(np.arctan2(T[:, 1] + k * T[:, 3] - e[1], d)) for k in (np.where(T[:, 3] > 8, .2, .05), 1.0))
    for a, h, lo, hi in zip(at, half, low, high):
        out |= (np.abs((az - a + 180) % 360 - 180) < h) & (up > lo) & (up < hi)
    return out


def _bridge(w, isle: np.ndarray) -> np.ndarray | None:
    """Points along the deck of the bridge that leads from the shore to it."""
    import shapely
    land = shapely.multipoints(isle)
    some = [f.geom for f in w.data["near"].get("infrastructure", []) if f.props.get("class") == "bridge" and f.geom.geom_type == "LineString" and 25 < f.geom.length < 260 and f.geom.distance(land) < 25]
    if not some:
        return None
    c = np.array([q.coords[0][:2] for q in (max(some, key=lambda q: q.length).interpolate(k, normalized=True) for k in np.linspace(.05, .95, 9))])
    y = w.height(*c.T)
    return np.column_stack([c[:, 0], np.linspace(y[0], y[-1], 9) + 1.0, c[:, 1]])


def views(w, free, framed: dict, most: float = 480.0) -> list[tuple]:
    """The best spot on the shore across, as views._found takes them, its lens and pitch in `framed`. `free(x, z)` says where one can stand."""
    if (own := of(w)) is None:
        return []
    g = w.grids[0]
    X, Z = g.centres()
    cx, cz = float(X[own].mean()), float(Z[own].mean())
    isle = np.column_stack([X[own], Z[own]])[:: max(1, int(own.sum() // 400))]
    top = w.height(*isle.T, "top")
    level, high = float(w.height(*isle.T).min()), float(np.quantile(top, .98))
    T = w.data.get("trees")
    T = np.zeros((0, 12), np.float32) if T is None else T
    way = _bridge(w, isle)
    side, rise = (q.ravel() for q in np.meshgrid(np.linspace(-26, 26, 14), np.linspace(-6, 12, 7)))
    best = None
    for a in np.radians(np.arange(0, 360, 6)):
        d = np.arange(70.0, most, 4)
        x, z = cx + d * math.sin(a), cz - d * math.cos(a)
        on = g.contains(x, z, 8)
        on[on] = free(x[on], z[on])
        for i in np.flatnonzero(on)[:14:3]:  # the shore itself, and a little up from it
            e = np.array([x[i], float(w.height(x[i], z[i])[0]) + EYE, z[i]])
            to = np.array([cx - e[0], cz - e[2]]) / d[i]
            off = isle - (e[0], e[2])
            turn = np.degrees(np.arctan2(to[0] * off[:, 1] - to[1] * off[:, 0], off @ to))
            wide, yaw = float(np.ptp(turn)), math.degrees(math.atan2(to[0], -to[1])) % 360
            f = sight.fan(w, e, 0, 358, 2.0, far=60000)
            P = np.column_stack([isle[:, 0], top - .5, isle[:, 1]])[::7]
            seen = float(f.sees(P, 2.0).mean())
            if seen < .25:
                continue
            open_ = 1 - _behind_leaves(T, e, np.degrees(np.arctan2(P[:, 0] - e[0], e[2] - P[:, 2])), np.degrees(np.arctan2(P[:, 1] - e[1], np.hypot(P[:, 0] - e[0], P[:, 2] - e[2])))).mean()
            if (seen := seen * float(open_)) < .4:
                continue
            clear = 1 - float(_behind_leaves(T, e, yaw + side, rise).mean())
            sky = f.skyline[np.abs((f.az - yaw + 180) % 360 - 180) < 24]
            up = math.degrees(math.atan2(high - e[1], d[i]))
            v = 1.2 * seen + 1.4 * clear + math.exp(-(math.log2(max(wide, 1) / 20) / 1.2) ** 2) + .7 * min(max(float(np.quantile(sky, .8)) - .5 * up, 0) / 9, 1)  # (with the hills behind it)
            v += .3 * min((e[1] - EYE - level) / 25, 1) - .4 * float(np.clip((d[i] - 380) / 100, 0, 1))
            mid = 0.0
            if way is not None:  # the bridge that leads to it belongs to the picture, laid out to one side and not end on (Eilean Donan was any tower by any shore)
                q = way - (e[0], 0, e[2])
                b = np.degrees(np.arctan2(to[0] * q[:, 2] - to[1] * q[:, 0], q[:, [0, 2]] @ to))
                far = float(b[np.abs(b).argmax()])
                shows = float(f.sees(way, 1.5).mean()) * float(np.clip((abs(far) - .5 * wide) / 14, 0, 1)) * (abs(far) < 48) * (np.hypot(q[:, 0], q[:, 2]).min() > 22)
                v += 1.6 * shows
                if shows > .2:
                    low, up_ = min(float(turn.min()), far), max(float(turn.max()), far)
                    v += .9 * (math.exp(-(math.log2((up_ - low) / 42) / .8) ** 2) - math.exp(-(math.log2(max(wide, 1) / 20) / 1.2) ** 2))
                    v -= .8 * float(np.clip((d[i] - 180) / 200, 0, 1))
                    mid, wide = (low + up_) / 2, .62 * (up_ - low)
            if best is None or v > best[0]:
                lens = float(np.clip(max(wide / .72, (1.4 if mid else 2.1) * float(np.quantile(sky, .95))), 24, 46))
                best = v, float(e[0]), float(e[2]), (yaw + mid) % 360, lens, up, mid != 0
    if best is None:
        return []
    v, x, z, yaw, lens, up, beside = best
    framed[x, z] = round(lens, 1), round(min((.04 if beside else .10) * lens, 4.0), 1)  # (with a bridge there is less that stands up, and more shore)
    return [(5.2 + v, x, z, yaw, up, None, _name(w, own, 0))]

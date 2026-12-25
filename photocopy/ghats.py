"""Ghats: the stone stairs on which the holy towns of India and Nepal go down to their river, all along the shore and on into the water.

The map knows them by name alone, as points; a coarse survey knows a bank. So the shore between such names becomes flights of steps, a length of twenty to forty
metres each with its own landings, its own stone, here and there with painted risers, and between two of them a bastion with a domed kiosk or a priest's great
parasol. `plan` says where, before any quay wall is thought of; `dig` lays the ground under them, last of all; `stand` builds them."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely
from scipy.spatial import cKDTree

from . import kit as K
from . import nd as ndimage
from . import surface
from .buildings import BLANK, TRIM

NAME = re.compile(r"\bghats?\b|घाट", re.I)
NOT = re.compile(r"hotel|hostel|guest|lodge|resort|rooms?\b|homestay|restaurant|cafe|police|road\b|marg\b|station|bank\b|school|parking|\bpass\b|western ghats|eastern ghats|railway|tours?\b|travel|stay\b|shop|store|\boyo\b", re.I)
RISE, TREAD, UNDER = .19, .37, 7  # metres of a step, and how many of them go on under the water
STONE = ("#b8a184", "#a8957c", "#c0a98c", "#ab9a84", "#b59c80", "#9f8f7a")
PAINT = (("#a8432f", "#e6dfd0"), ("#c2782f", "#e6dfd0"), ("#b5533a", "#d9b25a"), ("#d8a08a", "#ece6da"))


def _names(w) -> list[tuple[float, float]]:
    out = []
    for t in ("place", "land_use", "infrastructure", "building", "segment", "land"):
        for f in w.data["near"].get(t) or []:
            n = f.name or ""
            if NAME.search(n) and not NOT.search(n) and f.geom.area < 40000:
                c = f.geom.centroid
                out.append((c.x, c.y))
    return out


def _smooth(v: np.ndarray, metres: float, step: float) -> np.ndarray:
    return ndimage.gaussian_filter1d(v, metres / step, axis=0, mode="nearest")


def shore(w, g, wet: np.ndarray, step: float = 2.8) -> list[np.ndarray]:
    """The water's edge as smooth lines, a point every `step` metres."""
    import contourpy
    x, z = g.centres()
    out = []
    for q in contourpy.contour_generator(x[0], z[:, 0], ndimage.gaussian_filter(wet.astype(np.float32), 4 / g.cell)).lines(.5):
        ln = shapely.LineString(q)
        if ln.length < 40:
            continue
        n = max(int(ln.length / step), 8)
        p = np.array([ln.interpolate(s).coords[0] for s in np.linspace(0, ln.length, n)])
        out.append(_smooth(p, 9, step))
    return out


def plan(w) -> None:
    """w.data["ghats"]: the lengths of stairs, each with its shore, the way inland, how far it runs, and the heights of the water and of its top."""
    w.data.pop("ghats", None)
    if (w.place.get("cc") or "") not in ("IN", "NP") or not (w.data.get("wet") or {}) or w.data["wet"].get(0) is None or not w.data["wet"][0].any():
        return
    if not (names := _names(w)):
        return
    from . import embank
    g, wet, level = w.grids[0], np.asarray(w.data["wet"][0]), embank._flood(w, w.grids[0])
    if level is None:
        return
    lab, n = ndimage.label(wet)
    wide = np.bincount(lab.ravel(), minlength=n + 1) * g.cell ** 2 > 2500  # (no tank of a mill, no ditch)
    wide[0] = False
    wet = wide[lab]
    houses = [f.geom for f in w.data["near"].get("building") or [] if f.geom.area > 30]
    tree = shapely.STRtree(houses) if houses else None
    ground, half = w.ground[0], g.half - 25
    at = cKDTree(names)
    bays, rng = [], np.random.default_rng(int(abs(w.frame.lat * 1e4) + abs(w.frame.lon * 1e4)))
    for p in shore(w, g, wet):
        step = float(np.median(np.hypot(*np.diff(p, axis=0).T)))
        d = np.gradient(p, axis=0)
        d = _smooth(d / np.maximum(np.hypot(*d.T), 1e-6)[:, None], 12, step)
        n = np.stack([-d[:, 1], d[:, 0]], 1)
        n /= np.maximum(np.hypot(*n.T), 1e-6)[:, None]
        into = g.sample(wet.astype(np.float32), *(p + 5 * n).T) - g.sample(wet.astype(np.float32), *(p - 5 * n).T)
        n = -n if into.mean() > 0 else n
        on = (at.query(p)[0] < 95) & (np.abs(p - [g.cx, g.cz]).max(1) < half) & (g.sample(wet.astype(np.float32), *(p + 7 * n).T) < .4)
        k = int(70 / step)
        on = ndimage.binary_closing(np.pad(on, k), iterations=k)[k:-k] & (np.abs(p - [g.cx, g.cz]).max(1) < half) if on.any() else on  # one goes on into the next
        lab, m = ndimage.label(on)
        for i in range(1, m + 1):
            a, b = np.flatnonzero(lab == i)[[0, -1]]
            if (b - a) * step < 24:
                continue
            idx = np.arange(a, b + 1)
            free = np.full(len(idx), 30.0)
            if tree is not None:
                rays = [shapely.LineString([p[q] + 1 * n[q], p[q] + 34 * n[q]]) for q in idx]
                for r, h in tree.query(rays, predicate="intersects").T:
                    free[r] = min(free[r], shapely.Point(p[idx[r]]).distance(houses[h].intersection(rays[r])))
            j = 0
            while j < len(idx) - 6:
                e = min(j + int(rng.uniform(20, 42) / step), len(idx) - 1)
                e = len(idx) - 1 if len(idx) - 1 - e < 14 / step else e
                q = idx[j:e + 1]
                deep = float(np.clip(np.percentile(free[j:e + 1], 25) - 1.5, 9, 28))
                y0 = float(np.median(g.sample(level, *p[q].T)))
                back = float(np.median(ground_at(g, ground, p[q] + (deep + 5) * n[q])))
                top = y0 + float(np.clip(back - y0, 3.0, deep * RISE / TREAD))
                bays.append(dict(p=p[q], n=n[q], deep=deep, water=y0, top=top, seed=int(rng.integers(1 << 30)), ends=(j == 0, e == len(idx) - 1)))
                j = e
    if not bays:
        return
    for q in bays:
        q["steps"] = profile(q)
    w.data["ghats"] = bays
    w.data["ghat_ground"] = band(w, 4.0, 5.0)
    w.note("steps down to the river", "inferred", "names on the map", f"{len(bays)} flights of a ghat, {sum(float(np.hypot(*np.diff(q['p'], axis=0).T).sum()) for q in bays):,.0f} m of shore; how each is built is invented")


def ground_at(g, h: np.ndarray, p: np.ndarray) -> np.ndarray:
    return g.sample(h, *p.T)


def profile(q: dict) -> list[tuple[float, float]]:
    """(how far from the water a step begins, how high its tread lies), from the lowest under water to the platform on top."""
    rng = np.random.default_rng(q["seed"])
    count = max(int(round((q["top"] - q["water"]) / RISE)), 4)
    rise = (q["top"] - q["water"] - .06) / count
    each = int(rng.integers(8, 13))
    breaks = [k for k in range(each, count - 3, each)]
    tread = min(TREAD, (q["deep"] - .6) / count)
    spare = max(q["deep"] - count * tread, 0)
    landing = min(spare / (len(breaks) + 1), 3.2) if breaks else 0
    out, d = [], -UNDER * TREAD
    for k in range(-UNDER, count + 1):
        out.append((d, q["water"] + .06 + rise * k))
        d += TREAD if k < 0 else tread + (landing if k in breaks else 0)
    return out


def heights(q: dict, d: np.ndarray) -> np.ndarray:
    at, y = np.array(q["steps"]).T
    return y[np.clip(np.searchsorted(at, d, "right") - 1, 0, len(y) - 1)]


def _where(w, X: np.ndarray, Z: np.ndarray):
    """Of places: which bay, and how far inland from its shore; -1 and nothing where there is none beside them."""
    B = w.data["ghats"]
    P, N = np.concatenate([q["p"] for q in B]), np.concatenate([q["n"] for q in B])
    of = np.repeat(np.arange(len(B)), [len(q["p"]) for q in B])
    T = np.stack([-N[:, 1], N[:, 0]], 1)
    xy = np.stack([X.ravel(), Z.ravel()], 1)
    far, i = cKDTree(P).query(xy, distance_upper_bound=60)
    ok = np.isfinite(far)
    i = np.where(ok, i, 0)
    v = xy - P[i]
    d, along = (v * N[i]).sum(1), np.abs((v * T[i]).sum(1))
    of = np.where(ok & (along < 3.0), of[i], -1)
    return of.reshape(X.shape), np.where(ok, d, 1e4).reshape(X.shape)


def band(w, water: float = 3.0, land: float = 3.0) -> np.ndarray:
    """The cells of the finest ground that the stairs take up, with so many metres of the river and of the land behind."""
    g = w.grids[0]
    of, d = _where(w, *g.centres())
    deep = np.array([q["deep"] for q in w.data["ghats"]])
    return (of >= 0) & (d > -water - UNDER * TREAD) & (d < deep[np.maximum(of, 0)] + land)


def dig(w) -> None:
    """The ground under the stairs, last of all: a slope a hand below the treads, a bed deep enough for boats before them, and behind their top a street that is level with it."""
    if not w.data.get("ghats"):
        return
    g, h = w.grids[0], w.ground[0]
    of, d = _where(w, *g.centres())
    B, i = w.data["ghats"], np.maximum(of, 0)
    deep, top, water = (np.array([q[k] for q in B])[i] for k in ("deep", "top", "water"))
    out = h.copy()
    for k, q in enumerate(B):
        m = (of == k) & (d > -UNDER * TREAD - .5) & (d <= q["deep"] + 1.5)
        at, y = np.array(q["steps"]).T
        out[m] = np.interp(d[m], np.r_[at, q["deep"] + 1.6], np.r_[y[0] - .2, y]) - .10  # through the foot of every riser, and a hand lower
    bed = (of >= 0) & (d <= -UNDER * TREAD - .5) & (d > -26)
    out[bed] = np.minimum(h[bed], water[bed] - 1.7)
    t = np.clip((d - deep - 1.5) / 9, 0, 1)
    behind = (of >= 0) & (d > deep + 1.5) & (t < 1)
    out[behind] = ((top - .03) * (1 - t) + h * t)[behind]
    w.ground[0] = out.astype(h.dtype)
    dry = (of >= 0) & (d > .3) & (d < deep + 1) & w.data["wet"][0]
    if dry.any():
        from . import embank
        embank._dry(w, dry)


def pave(w, k: np.ndarray) -> np.ndarray:
    """No grass and no cliff on them: `k` is twice as fine as the ground."""
    m = w.data.get("ghat_ground")
    if m is None:
        return k
    k[np.kron(m, np.ones((2, 2), bool)) & (k != surface.BED)] = surface.PAVING
    return k


def treads(w, X: np.ndarray, Z: np.ndarray) -> np.ndarray:
    """The height of the step at a place, far down where there is none."""
    out = np.full(X.shape, -1e4, np.float32)
    if w.data.get("ghats"):
        of, d = _where(w, X, Z)
        for k, q in enumerate(w.data["ghats"]):
            m = (of == k) & (d > -UNDER * TREAD) & (d <= q["deep"] + 1.2)
            out[m] = heights(q, d[m])
    return out


def _ribbon(M, lo: np.ndarray, hi: np.ndarray, N: np.ndarray, kind, along: np.ndarray, v0: float, v1: float) -> None:
    k, m = len(M.P), len(lo)
    M.P += [tuple(q) for q in np.stack([lo, hi], 1).reshape(-1, 3).tolist()]
    M.N += [tuple(q) for q in np.repeat(N, 2, 0).tolist()]
    M.U += [t for u in along.tolist() for t in ((u, v0), (u, v1))]
    M.K += [kind] * (2 * m)
    M.R += [0] * (2 * m)
    M.dress(kind, 2 * m)
    turn = np.dot(np.cross(lo[1] - lo[0], hi[0] - lo[0]), N[0]) < 0
    for i in range(k, k + 2 * m - 2, 2):
        a, b, c, d = i, i + 2, i + 3, i + 1
        M.T += [(a, c, b), (a, d, c)] if turn else [(a, b, c), (a, c, d)]


def _flight(M, q: dict, rng, low) -> None:
    p, n = q["p"], q["n"]
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    up = np.tile([0.0, 1.0, 0.0], (len(p), 1))
    out = np.stack([-n[:, 0], np.zeros(len(n)), -n[:, 1]], 1)
    at = lambda d, y: np.stack([p[:, 0] + n[:, 0] * d, np.full(len(p), y), p[:, 1] + n[:, 1] * d], 1)
    S = [*q["steps"], (q["deep"] + 1.6, None)]
    for i, ((d0, y), (d1, _)) in enumerate(zip(S, S[1:])):
        under = q["steps"][i - 1][1] if i else y - .5
        painted = q["paint"] and y > q["water"] + .5
        _ribbon(M, at(d0, under), at(d0, y), out, f"coat{i % 2}" if painted else "riser", along, under, y)
        _ribbon(M, at(d0 - .02, y), at(d1, y), up, "tread", along, d0, d1)
    # its two ends, down into the ground
    for e, s in ((0, 1), (-1, -1)):
        t = s * (p[1] - p[0] if s > 0 else p[-1] - p[-2])
        t = -t * s / max(np.hypot(*t), 1e-6) if s > 0 else (p[-1] - p[-2]) / max(np.hypot(*(p[-1] - p[-2])), 1e-6)
        for (d0, y), (d1, _) in zip(S, S[1:]):
            a, b = p[e] + n[e] * d0, p[e] + n[e] * d1
            f = [min(float(low(*v)), y) - 1.2 for v in (a, b)]
            Q = [(a[0], f[0], a[1]), (b[0], f[1], b[1]), (b[0], y, b[1]), (a[0], y, a[1])]
            if np.dot(np.cross(np.subtract(Q[1], Q[0]), np.subtract(Q[2], Q[0])), (t[0], 0, t[1])) < 0:
                Q = Q[::-1]
            M.face(Q, (float(t[0]), 0.0, float(t[1])), "riser")


def _parasol(M, c, y: float, r: float, rng) -> None:
    """Of split cane or cotton on a bamboo pole that leans a little, over a low wooden bench: a priest of the shore sits under it."""
    from . import ornament as o
    lean = rng.normal(0, .09, 2)
    h = float(rng.uniform(2.0, 2.5))
    tip = (c[0] + lean[0] * h, c[1] + lean[1] * h)
    M.bar((c[0], y, c[1]), (tip[0], y + h, tip[1]), .055, kind="pole", sort=K.ROD)
    hue = ("cane", "cane", "cane", "cloth0", "cloth1")[int(rng.integers(5))]
    o.lathe(M, tip, [(r, y + h - .42), (.72 * r, y + h - .16), (.36 * r, y + h + .02), (0, y + h + .10)], 14, hue, sweep=o.TAU, crease=1.4)
    o.lathe(M, tip, [(0, y + h + .06), (.36 * r, y + h - .02), (.72 * r, y + h - .20), (r, y + h - .44)], 14, hue, sweep=o.TAU, crease=1.4)
    a = rng.uniform(0, math.pi)
    M.box((c[0] + .5 * math.cos(a), c[1] + .5 * math.sin(a)), (math.cos(a), math.sin(a)), (.95, .6), y + .30, y + .38, "pole", under=True)
    for u, v in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        x = (c[0] + .5 * math.cos(a) + .85 * u * math.cos(a) - .5 * v * math.sin(a), c[1] + .5 * math.sin(a) + .85 * u * math.sin(a) + .5 * v * math.cos(a))
        M.box(x, (math.cos(a), math.sin(a)), (.05, .05), y - .05, y + .31, "pole")


def _bastion(M, q: dict, k: int, rng, low) -> None:
    """A pier of masonry that the steps of two lengths run up against, standing out into the river: round or eight-sided, its top a platform."""
    from . import mughal
    from . import ornament as o
    p, n = q["p"][k], q["n"][k]
    r, S = float(rng.uniform(2.0, 3.4)), q["steps"]
    d = float(rng.uniform(.12, .5)) * q["deep"]
    y = heights(q, np.array([d + r]))[0] + .02
    c = p + n * d
    foot = min(q["water"] - 2.2, float(low(*c)) - 1)
    sides = 8 if rng.random() < .6 else 20
    start = math.atan2(n[1], n[0]) + math.pi / sides
    o.lathe(M, tuple(c), [(r * 1.10, foot), (r * 1.04, q["water"] + .4), (r, y - .32), (r * 1.06, y - .30), (r * 1.06, y - .02), (r * 1.02, y)], sides, "bastion", start=start, sweep=o.TAU, crease=.3)
    M.face([(a, y, b) for a, b in o.ngon(tuple(c), r * 1.02, sides, start)], (0.0, 1.0, 0.0), "tread")
    w = rng.random()
    if w < .45:
        was = dict(M.wear)
        stone = STONE[int(rng.integers(len(STONE)))]
        M.wear.update({BLANK: (K.STONE, stone, .5), TRIM: (K.STONE, stone, .5)})
        mughal.build(M, {"is": "chattri", "wide": round(min(1.5 * r, 4.2), 2), "tall": round(min(1.5 * r, 4.2) * 1.45, 2), "at": [float(c[0]), y, float(c[1])], "sides": 8 if rng.random() < .6 else 4, "dome": ("#d8cdb8", stone, "#c98f6a")[int(rng.integers(3))]})
        M.wear = was
    elif w < .85:
        _parasol(M, c, y, float(rng.uniform(1.3, 1.7)), rng)


def stand(w, out: K.Kit) -> None:
    if not (B := w.data.get("ghats")):
        return
    g = w.grids[0]
    low = lambda x, z: float(np.ravel(g.sample(w.ground[0], np.array([x]), np.array([z])))[0])
    for i, q in enumerate(B):
        rng = np.random.default_rng(q["seed"] + 5)
        stone = STONE[int(rng.integers(len(STONE)))]
        dim = tuple(int(stone[k:k + 2], 16) for k in (1, 3, 5))
        shade = lambda f: "#" + "".join(f"{int(min(v * f, 255)):02x}" for v in dim)
        q["paint"] = PAINT[int(rng.integers(len(PAINT)))] if rng.random() < .3 else None
        coat = q["paint"] or (stone, stone)
        M = K.Kit({"riser": (K.STONE, shade(.93), .55), "tread": (K.STONE, shade(1.04), .8), "bastion": (K.STONE, shade(.97), .42), "coat0": (K.PLASTER, coat[0], 0), "coat1": (K.PLASTER, coat[1], 0),
                   "pole": (K.WOOD, "#8a6f4c", 0), "cane": (K.WOOD, "#c4a878", 0), "cloth0": (K.PLASTER, "#d98a2b", 0), "cloth1": (K.PLASTER, "#b8412c", 0)}, q["water"])
        _flight(M, q, rng, low)
        if not q["ends"][0]:
            _bastion(M, q, 0, rng, low)
        long = float(np.hypot(*np.diff(q["p"], axis=0).T).sum())
        for _ in range(rng.poisson(long / 16)):  # the priests' parasols stand on the landings and on top
            k, wide = int(rng.integers(2, len(q["p"]) - 2)), [(a[0], b[0], a[1]) for a, b in zip(q["steps"], [*q["steps"][1:], (q["deep"] + 3, 0)]) if b[0] - a[0] > 1.7 and a[1] > q["water"]]
            if wide:
                a, b, y = wide[int(rng.integers(len(wide)))]
                _parasol(M, q["p"][k] + q["n"][k] * (a + b) / 2, y, float(rng.uniform(1.2, 1.7)), rng)
        out.join(M)


def moor(w) -> None:
    """Wooden boats, their bows on the lowest steps, side by side."""
    if not (B := w.data.get("ghats")):
        return
    rng = np.random.default_rng(77)
    boats = w.data.setdefault("boats", [])
    for q in B:
        along = np.r_[0, np.cumsum(np.hypot(*np.diff(q["p"], axis=0).T))]
        s = 3.5 + rng.uniform(0, 6)
        while s < along[-1] - 3.5 and len(boats) < 160:
            long = float(rng.uniform(5.2, 7.4))
            if rng.random() < .62:
                x, z = np.interp(s, along, q["p"][:, 0]), np.interp(s, along, q["p"][:, 1])
                n = q["n"][min(int(np.searchsorted(along, s)), len(along) - 1)]
                turn = math.atan2(n[1], n[0]) + rng.normal(0, .12)
                d = .9 + long / 2 + rng.uniform(0, 1.2)
                boats.append(dict(at=(float(x - n[0] * d), q["water"], float(z - n[1] * d)), way=(math.cos(turn), math.sin(turn)), long=long, ashore=False, look=int(rng.integers(1 << 30)), kind="south"))
            s += float(rng.uniform(2.4, 3.4))

"""What colour the roofs of a place are, seen from above.

A satellite's pixel is ten metres wide and most roofs are smaller, so a pixel over a town is a blend. But the map says how much of each
pixel is roof, how much is street and what the rest is; a few hundred pixels of a quarter, each blended differently, then say what
colour its roofs must be for all of them to come out as they did. A large roof has pixels of its own. In the United States there is
an aerial picture fine enough for every house.

It says the colour and not the material. Held against 86,000 roofs of 16 towns that somebody had described, the colour named the right
roofing for 61 in 100 where the almanac alone did for 58: old tiles, rusted iron and brown felt are much alike from orbit.
"""

from __future__ import annotations

import numpy as np
import shapely
from . import nd as ndimage

from . import surface
from .raster import Grid

TILE = 64  # cells of a quarter: half a kilometre in the middle ring
PARTS = ("roof", "road", "wood", "grass", "field", "yard", "bare")
OF_COVER = {10: 2, 95: 2, 20: 3, 30: 3, 90: 3, 100: 3, 40: 4, 50: 5, 60: 6}
GREY = np.array([.3, .6, .1])
BLUR = 5.0  # metres: a picture's own softness beside its 10 m


def _shares(w, r: int, shapes: list) -> tuple[np.ndarray, np.ndarray]:
    """How much of each cell every one of PARTS is, as the satellite blurs it; and which building each quarter-wide cell belongs to, plus one."""
    g, fine = w.grids[r], 4
    f = Grid(g.half, g.n * fine, g.cx, g.cz)
    tag = surface.rasterize([(q, i + 1) for i, q in enumerate(shapes)], f, np.int32)
    lanes = [s.geom.buffer(surface.width_of(s) / 2, cap_style="flat") for s in w.data["near" if r == 0 else "mid"].get("segment", [])
             if s.props.get("subtype") == "road" and s.props.get("class") in surface.CARRIAGE and not surface.raised(s)]
    road = (surface.rasterize([(q, 1) for q in lanes], f) > 0) & (tag == 0)
    part = lambda m: m.reshape(g.n, fine, g.n, fine).mean((1, 3), dtype=np.float32)
    F = np.zeros((len(PARTS), g.n, g.n), np.float32)
    F[0], F[1] = part(tag > 0), part(road)
    cover, rest = w.data["covers"][r], 1 - F[0] - F[1]
    for c, i in OF_COVER.items():
        F[i] += rest * (cover == c)
    for i in range(len(F)):
        F[i] = ndimage.gaussian_filter(F[i], BLUR / g.cell)
    return F, tag


def _unmix(F, y, ok, n: int = TILE, hold: float = 6.0) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The colour of every part in every quarter (rows, columns, part, rgb), how many cells' worth of roof each was read from, and the whole place's."""
    P, m = len(F), F.shape[1] // n
    A, B = np.zeros((m, m, P, P)), np.zeros((m, m, P, 3))
    add = lambda a: (a * ok).reshape(m, n, m, n).sum((1, 3), dtype=np.float64)
    for i in range(P):
        for j in range(i, P):
            A[:, :, i, j] = A[:, :, j, i] = add(F[i] * F[j])
        for c in range(3):
            B[:, :, i, c] = add(F[i] * y[..., c])
    # each quarter hears its neighbours at half their weight
    k = np.array([.5, 1, .5])
    for ax in (0, 1):
        A, B = (ndimage.correlate1d(a, k, ax, mode="constant") for a in (A, B))
    a, b = A.sum((0, 1)), B.sum((0, 1))
    usual = np.array([[.16, .145, .125], [.12, .115, .11], [.03, .045, .025], [.06, .08, .04], [.1, .09, .06], [.14, .13, .11], [.2, .17, .13]])
    whole = np.clip(np.linalg.solve(a + np.eye(P) * 40, b + usual * 40), .012, .7)
    C = np.linalg.solve(A + np.eye(P) * hold, B + whole * hold)
    return np.clip(C, .012, .7), A[:, :, 0, 0], whole


def _spread(C, n: int) -> np.ndarray:
    """A number for each quarter, sliding from middle to middle, for each cell."""
    m = C.shape[0]
    at = np.clip((np.arange(m * n) + .5) / n - .5, 0, m - 1)
    return ndimage.map_coordinates(C, np.meshgrid(at, at, indexing="ij"), order=1, output=np.float32)


def look(w) -> dict | None:
    """Put `roof_seen`, linear r, g, b and how sure, on every building of the map, and say what the roofs and the streets are like on the
    whole: {roof, road: rgb, sure, places}. None where there is no picture or no town."""
    done = None
    for r, scope in ((1, "mid"), (0, "near")):
        some = [f for f in (w.data.get(scope) or {}).get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and not f.props.get("is_underground")]
        sat, cover = ((w.data.get(k) or [None] * 2)[r] for k in ("sats", "covers"))
        if r == 0:
            _aerial(w, some)
            continue
        if len(some) < 25 or sat is None or cover is None:
            continue
        g = w.grids[r]
        shapes = [f.geom for f in some]
        F, tag = _shares(w, r, shapes)
        y = np.asarray(sat, np.float32)
        ok = np.isfinite(y).all(-1) & ~np.isin(cover, (70, 80)) & (F.sum(0) > .85)
        # map and picture can lie a few metres apart: slide until the roofs fit best
        town = ok & (ndimage.uniform_filter(F[0], 9) > .06)
        if town.sum() < 200:
            continue
        light = y @ GREY.astype(np.float32)

        def off(dr, dc):
            v = ndimage.shift(light, (dr, dc), order=1, mode="nearest")[town]
            X = F[:, town]
            c = np.linalg.solve(X @ X.T + np.eye(len(X)) * 5, X @ v)
            return float(((v - c @ X) ** 2).mean())
        best = min(((off(a, b) + 1e-9 * (a * a + b * b), a, b) for a in (-1, 0, 1) for b in (-1, 0, 1)))
        if best[1] or best[2]:
            y = ndimage.shift(y, (best[1], best[2], 0), order=1, mode="nearest")
        C, much, whole = _unmix(F, y, ok)
        # what is left for the roofs in each cell when all else has had its share
        mean = np.stack([_spread(C[:, :, 0, c], TILE) for c in range(3)], -1)
        left = y.copy()
        for i in range(1, len(PARTS)):
            for c in range(3):
                left[..., c] -= F[i] * _spread(C[:, :, i, c], TILE)
        full = F[0] > .45
        own = np.where(full[..., None], left / np.maximum(F[0], .45)[..., None], 0)
        # each building's own cells, counted in quarters of a cell each way
        r4, c4 = np.nonzero(tag)
        who, at = tag[r4, c4] - 1, (r4 // 4, c4 // 4)
        weigh = (full[at] * np.clip((F[0][at] - .45) / .4, 0, 1)) / 16
        n = np.bincount(who, weigh, len(some))
        c0 = np.clip(((np.array([(q.centroid.x, q.centroid.y) for q in shapes]) - (g.cx, g.cz) + g.half) / g.cell).astype(int), 0, g.n - 1)
        near = mean[c0[:, 1], c0[:, 0]]
        seen = np.stack([np.bincount(who, weigh * own[..., c][at], len(some)) for c in range(3)], -1) / np.maximum(n, 1e-6)[:, None]
        t = (n / (n + 2.5))[:, None]  # one's own cells against the quarter
        rgb = np.clip(near * (1 - t) + seen * t, .012, .75)
        q = _spread(much, TILE)[c0[:, 1], c0[:, 0]]
        sure = np.clip(.25 + .35 * q / (q + 40) + .3 * t[:, 0], 0, .9)
        for f, v, s in zip(some, rgb, sure):
            f.props["roof_seen"] = [round(float(a), 4) for a in v] + [round(float(s), 2)]
        done = dict(roof=[round(float(v), 4) for v in whole[0]], road=[round(float(v), 4) for v in whole[1]], buildings=len(some), sure=round(float(np.average(sure)), 2))
    if done:
        near = (w.data.get("near") or {}).get("building", [])
        by = {f.props.get("id"): f.props["roof_seen"] for f in w.data["mid"].get("building", []) if f.props.get("roof_seen")}
        for f in near:
            if f.props.get("roof_seen") is None and f.props.get("id") in by:
                f.props["roof_seen"] = by[f.props["id"]]
        w.data.setdefault("dossier", {})["roofs.seen"] = dict(value=done["roof"], how="surveyed", source="Sentinel-2", sure=done["sure"], detail="linear light; streets " + ", ".join(f"{v:.2f}" for v in done["road"]))
        w.note("colour of the roofs", "surveyed", "Sentinel-2" + (" and pictures from the air" if w.data.get("aerial") is not None else ""), "the light of roofs, streets and gardens told apart, quarter by quarter; a large roof has its own, a small one its quarter's")
    return done


def _aerial(w, some: list) -> None:
    """Every roof near by from an aerial picture, brought to the satellite's light."""
    air, sat = w.data.get("aerial"), (w.data.get("sats") or [None])[0]
    if air is None or sat is None or not some:
        return
    g = w.grids[0]
    a = Grid(g.half, air.shape[0], g.cx, g.cz)
    v = np.clip(np.asarray(air, np.float32), 0, 1) ** 2.2
    k = a.n // g.n
    low = v.reshape(g.n, k, g.n, k, 3).mean((1, 3))
    gain = np.median(sat, (0, 1)) / np.maximum(np.median(low, (0, 1)), 1e-4)
    shapes = [f.geom.buffer(-1.2) for f in some]
    tag = surface.rasterize([(q, i + 1) for i, q in enumerate(shapes)], a, np.int32)
    n = np.bincount(tag.ravel(), minlength=len(some) + 1)[1:]
    idx = np.arange(1, len(some) + 1)
    mid = np.stack([ndimage.median(v[..., c], tag, idx) for c in range(3)], -1) * gain
    for f, c, m in zip(some, mid, n):
        if m >= 40:
            s = min(.9, .6 + m / 1500)
            f.props["roof_seen"] = [round(float(np.clip(q, .012, .75)), 4) for q in c] + [round(s, 2)]

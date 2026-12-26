"""Pillars, plinths and the feet of flagpoles that a map draws as buildings: stone, piece by piece, with no windows, doors or shops in them (three
flagpoles before St Mark's stood in three small houses, and Nelson's Column had a shop in its foot)."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import kit as K
from . import ornament as o
from .ornament import BLANK, LEVEL, TRIM

NAMED = re.compile(r"\b(column|pillar|obelisk|flagpole|cenotaph|colonna|obelisco|colonne|obélisque|s[äa]ule|obelisk|zuil|columna|coluna|kolumna|sloup|oszlop|колонна|столп|steles?|stela)\b|\w(säule|denkmal|zuil)\b", re.I)
HOMES = ("residential", "commercial", "education", "medical", "industrial", "transportation", "service", "agricultural", "entertainment", "religious")


def is_one(p: dict, poly, sub) -> bool:
    if p.get("subtype") in HOMES or p.get("num_floors") or poly.area > 700:
        return False
    high, tops = float(p.get("height") or 0), [float(q.get("height") or 0) for q, _ in sub or []]
    if 0 < high < 1.2 and poly.area < 150:
        return True
    slim = any(g.area < 60 and float(q.get("height") or 0) - float(q.get("min_height") or 0) > 2.4 * math.sqrt(g.area) for q, g in sub or [])
    return bool(NAMED.search(p.get("name") or "")) and slim and max(tops) > 5


def raise_(s: dict) -> K.Kit:
    stone = s["colour"] or "#c6bfae"
    M = K.Kit({BLANK: (K.STONE, stone, 0), TRIM: (K.STONE, stone, 5.1), LEVEL: (K.STONE, stone, 0)})
    for low, high, g in s["parts"]:
        r, c = math.sqrt(g.area / math.pi), (g.centroid.x, g.centroid.y)
        y0, y1 = s["at"] + low - (.6 if low < .3 else .02), s["at"] + high
        round_ = 4 * math.pi * g.area / g.length ** 2
        if high - low > 6 * r and round_ > .72:
            o.column(M, c, y0, y1, r * .92, "corinthian")
            continue
        g = shapely.geometry.polygon.orient(g.simplify(.03))
        P = np.asarray(g.exterior.coords)[:-1, :2]
        if round_ > .93 and len(P) > 7:
            o.lathe(M, c, [(r, y0), (r, y1 - .06), (r - .06, y1), (0, y1)], 24, BLANK)
            continue
        for a, b in zip(P, np.roll(P, -1, 0)):
            if np.hypot(*(b - a)) > .02:
                o.pane(M, [(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], BLANK, tuple(np.array([(a + b)[0] / 2, (y0 + y1) / 2, (a + b)[1] / 2]) - _out(g, a, b)))
        for t in shapely.constrained_delaunay_triangles(g).geoms:
            M.level([tuple(q) for q in np.asarray(t.exterior.coords)[:3, :2]], y1, LEVEL)
    return M


def _out(g, a, b) -> np.ndarray:
    d = (b - a) / np.hypot(*(b - a))
    n = np.array([d[1], -d[0]])
    m = (a + b) / 2 + n * .02
    n = -n if g.contains(shapely.Point(*m)) else n
    return np.array([n[0], 0, n[1]])

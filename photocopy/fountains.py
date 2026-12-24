"""Fountains: a basin that suits its country and its size, and the water in it.

`plan` settles what a fountain is, and both of its halves are made from that: `raise_fountain` cuts the stone, and `water` says
where the jets leave and how fast, which rims water runs over, and where it lies, for the page to set moving (fountains.ts)."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

import numpy as np
import shapely

from . import masses as ms
from . import ornament as o
from .ornament import GLASS, IRON, TRIM

OLD = {"IT", "VA", "FR", "ES", "PT", "MT", "HR", "SI", "AT", "CZ", "PL", "HU", "DE", "CH", "BE", "GR", "RO", "MX", "PE", "BO", "CO", "GT", "CU", "AR", "SM"}
ROMAN = re.compile(r"mader?no|bernini|gemelle", re.I)
G = 9.81
MOST = 48  # jets to a fountain


@dataclass
class Plan:
    style: str
    c: tuple
    r: float
    rim: float  # height of the basin's edge over the ground
    wide: float  # and its breadth
    pool: float  # where the water lies
    bowls: list = field(default_factory=list)  # radius and rim height of each, from the lowest
    jets: list = field(default_factory=list)  # where it leaves (x, y, z), how fast (x, y, z), its breadth, where it lands
    veils: list = field(default_factory=list)  # radius and height of an edge water runs over, and where it lands


def _up(rise: float) -> float:
    return math.sqrt(2 * G * rise)


def _arch(p, to, rise: float, wide: float) -> list:
    """A jet from p that tops out `rise` above it and comes down at `to`."""
    v = _up(rise)
    t = v / G + math.sqrt(2 * max(rise + p[1] - to[1], 0.01) / G)
    return [*p, (to[0] - p[0]) / t, v, (to[2] - p[2]) / t, wide, to[1]]


def plan(j, cc: str = "", name: str = "") -> Plan:
    g, c = j.ground, j.poly.centroid
    c, r = (c.x, c.y), math.sqrt(j.poly.area / math.pi)
    rng = np.random.default_rng(j.seed + 11)
    round_ = ms.compact(shapely.convex_hull(j.poly)) > 0.83  # many a basin's edge goes in and out
    rim, wide = float(np.clip(r * 0.16, 0.45, 0.9)), float(np.clip(r * 0.07, 0.16, 0.45))
    old = cc in OLD
    if n := j.tags.get("spouts"):  # one jet of many, out of a pool or a pavement
        g = max(g, j.tags.get("pool") or g)
        high = float(j.tags.get("height") or np.clip(1.2 + .07 * n, 1.4, 4))
        return Plan("spout", c, .5, g + .04, .05, g, jets=[[*(c[0], g + .05, c[1]), 0, _up(min(high, 40)), 0, .05, g]])
    if not round_:
        style = "long"
    elif r < 1.3:
        style = "small"
    elif ROMAN.search(name) or cc == "VA" and j.tags.get("height") and 4 < r < 6:
        style = "roman"
    elif r > 3.2 and rng.random() < (0.25 if old else 0.65):
        style = "plaza"
        rim, wide = 0.45, 0.5
    else:
        style = "tiers"
    p = Plan(style, c, r, g + rim, wide, g + rim * 0.72)
    x, z = c
    ring = lambda n, q, turn=0.0: [(x + q * math.cos(a + turn), z + q * math.sin(a + turn)) for a in np.arange(n) * 2 * math.pi / n]
    if style == "small":
        p.jets.append([x, p.pool + 0.02, z, 0, _up(max(0.35, r * 0.6)), 0, 0.02, p.pool])
    elif style == "roman":  # a broad granite bowl on a baluster, and over it a cap like a mushroom's, which breaks one tall plume into a veil
        s = r / 5
        p.bowls = [(3.05 * s, g + 3.5 * s), (1.35 * s, g + 5.7 * s)]
        top = g + 6.35 * s
        for k in range(9):  # one bunch of pipes, so that it stands as a plume
            a, out = k * 2.4, 0.0 if k == 0 else 0.35 + 0.12 * (k % 3)
            p.jets.append([x + 0.05 * out * math.cos(a), top, z + 0.05 * out * math.sin(a), out * math.cos(a), _up((3.6 - 0.22 * k) * s), out * math.sin(a), 0.055, p.bowls[1][1]])
        p.veils = [(1.35 * s, g + 5.45 * s, p.bowls[0][1] - 0.1), (3.05 * s, p.bowls[0][1] - 0.02, p.pool)]
    elif style == "plaza":
        high = float(np.clip(r * 0.8, 2, 9))
        for q, (a, b) in enumerate([(x, z), *ring(6, r * 0.09)]):
            p.jets.append([a, p.pool + 0.05, b, 0, _up(high * (1 if q == 0 else 0.72)), 0, 0.05, p.pool])
        n = int(np.clip(round(r * 3.2), 10, MOST - 8))
        for (a, b), (e, f) in zip(ring(n, r * 0.84), ring(n, r * 0.30)):
            p.jets.append(_arch((a, p.pool + 0.05, b), (e, p.pool, f), float(np.clip(r * 0.28, 0.9, 2.6)), 0.026))
    elif style == "tiers":
        h, y = float(np.clip(r * 0.95, 1.4, 7.5)), g + rim * 0.5
        p.bowls = [(r * a, y + h * b) for a, b in ((0.46, 0.52), (0.24, 0.86))[: 2 if r > 2.4 else 1]]
        top = p.bowls[-1][1] + h * 0.18
        p.jets.append([x, top, z, 0, _up(max(0.4, r * 0.14)), 0, 0.03, p.bowls[-1][1]])
        lands = [p.pool] + [b[1] for b in p.bowls]
        p.veils = [(a, y1 + 0.03, lands[k]) for k, (a, y1) in enumerate(p.bowls)]
        if r > 2.4:  # and spouts from the edge towards the middle
            for (a, b), (e, f) in zip(ring(8, r * 0.86), ring(8, r * 0.5)):
                p.jets.append(_arch((a, p.pool + 0.05, b), (e, p.pool, f), 0.35 + r * 0.09, 0.022))
    else:  # a line of jets down a long basin
        q = np.asarray(shapely.minimum_rotated_rectangle(j.poly).exterior.coords)[:4]
        e = [(q[k] + q[(k + 1) % 4]) / 2 for k in range(4)]
        a, b = (e[0], e[2]) if np.hypot(*(e[0] - e[2])) > np.hypot(*(e[1] - e[3])) else (e[1], e[3])
        long, across = float(np.hypot(*(b - a))), float(j.poly.area / max(np.hypot(*(b - a)), 0.1))
        n = int(np.clip(round(long / max(1.6, across * 0.45)), 1, 24))
        for k in range(n):
            m = a + (b - a) * (k + 0.5) / n
            if j.poly.buffer(-0.3).contains(shapely.Point(m)):
                p.jets.append([float(m[0]), p.pool + 0.03, float(m[1]), 0, _up(float(np.clip(across * 0.4, 0.5, 3.2))), 0, 0.032, p.pool])
    return p


def _of(j) -> Plan:
    return plan(j, j.tags.get("cc") or "", j.tags.get("name") or "")


def basins(w):
    """The ground plans of the fountains that get built, whose water isn't the map's lakes and ponds to fill."""
    found = []
    for f in w.data["near"].get("infrastructure", []):
        t = dict(f.props.get("source_tags") or [])
        if (f.props.get("class") == "fountain" or t.get("amenity") == "fountain") and f.geom.area > 0 and w.grids[0].contains(f.geom.centroid.x, f.geom.centroid.y, 6):
            found.append(f.geom.buffer(0.5))
    return shapely.unary_union(found)


def raise_fountain(j, M, look, rng):
    """The stone, and still water under the moving, for programs that only take the shapes."""
    p = _of(j)
    g, c, r, w, rim = j.ground, p.c, p.r, p.wide, p.rim
    if p.style == "long":
        q = ms.corners(shapely.convex_hull(j.poly).simplify(0.1))
        h = rim - g
        o.moulding(M, q, [(0, j.base - 0.3), (0, g + h * 0.6), (w * 0.4, g + h * 0.8), (w * 0.4, rim), (-w, rim), (-w, g + h * 0.6)], True)
        M.level([tuple(v) for v in q], p.pool - 0.02, GLASS)
        return rim, False, False
    if p.style == "spout":
        o.lathe(M, c, [(.09, j.base - .1), (.09, rim), (0, rim)], 8, IRON)
        return rim, False, False
    n, h = o.sides_for(r, j.near), rim - g
    if p.style == "plaza":
        edge = [(r, j.base - 0.3), (r, rim - 0.04), (r - 0.04, rim), (r - w, rim), (r - w, g + h * 0.4)]
    else:
        edge = [(r, j.base - 0.3), (r, g + h * 0.10), (r - w * 0.35, g + h * 0.16), (r - w * 0.45, g + h * 0.62), (r - w * 0.1, g + h * 0.78), (r + w * 0.25, g + h * 0.86), (r + w * 0.25, rim - 0.03), (r + w * 0.15, rim), (r - w, rim), (r - w, g + h * 0.4)]
    if p.style == "roman":  # eight-sided, on a step
        o.lathe(M, c, [(r * 1.16, j.base - 0.3), (r * 1.16, g + 0.17), (r * 0.9, g + 0.17)], 40, TRIM, crease=0.5)
        o.lathe(M, c, edge, 8, TRIM, start=math.pi / 8, crease=0.5)
    else:
        o.lathe(M, c, edge, n, TRIM, crease=0.5)
    o.lathe(M, c, [(r - w, p.pool - 0.02), (0, p.pool - 0.02)], n, GLASS)
    top = rim
    y = g + 0.1
    for k, (R, Y) in enumerate(p.bowls):
        m = max(20, o.sides_for(R, j.near)) if j.near else 14
        if p.style == "roman" and k == 1:  # the cap: a dome turned down over a short stem, cut in rows of scales
            o.lathe(M, c, [(R * 0.34, y - 0.1), (R * 0.42, y + (Y - y) * 0.3), (R * 0.26, y + (Y - y) * 0.55), (R * 0.40, Y - R * 0.34)], m, TRIM, crease=0.9)
            o.lathe(M, c, [(R * 0.40, Y - R * 0.34), (R * 0.95, Y - R * 0.24), (R, Y - R * 0.14), (R * 0.97, Y), (R * 0.82, Y + R * 0.2), (R * 0.52, Y + R * 0.38), (R * 0.22, Y + R * 0.47), (0, Y + R * 0.49)], m, TRIM, crease=0.9, lobes=16, depth=0.05)
            top = Y + R * 0.49
            break
        s, t = R * (0.30 if p.style == "roman" else 0.42), Y - R * 0.32
        foot = y - 0.1
        o.lathe(M, c, [(s, foot), (s, foot + (t - foot) * 0.10), (s * 0.72, foot + (t - foot) * 0.16), (s * 0.62, foot + (t - foot) * 0.26), (s * 0.86, foot + (t - foot) * 0.46), (s * 0.80, foot + (t - foot) * 0.60), (s * 0.5, foot + (t - foot) * 0.80), (s * 0.56, foot + (t - foot) * 0.88), (s * 0.95, t)], m, TRIM, crease=0.9)
        o.lathe(M, c, [(s * 0.95, t), (R * 0.62, Y - R * 0.24), (R * 0.90, Y - R * 0.13), (R * 0.985, Y - R * 0.05), (R, Y - 0.02), (R * 0.985, Y + 0.05), (R * 0.93, Y + 0.05), (R * 0.88, Y - R * 0.04)], m, TRIM, crease=0.9)
        o.lathe(M, c, [(R * 0.92, Y - 0.02), (0, Y - 0.02)], m, GLASS)
        y, top = Y - 0.05, Y
    if p.style == "tiers":
        h = float(np.clip(r * 0.95, 1.4, 7.5)) * 0.18
        o.finial(M, c, top, h)
        top += h
    elif p.style in ("plaza", "small"):
        for q in p.jets[: 40 if j.near else 0]:
            o.lathe(M, (q[0], q[2]), [(0.05, p.pool - 0.1), (0.035, q[1]), (0, q[1])], 6, IRON)
    return top, False, False


def water(jobs) -> list[dict]:
    """For the page: the pools, the jets and the veils of every fountain near by."""
    out = []
    for j in jobs:
        look = j.tags.get("look")
        if not j.near or look is None or look.what != "fountain":
            continue
        p = _of(j)
        d = dict(at=[round(p.c[0], 2), round(j.ground, 2), round(p.c[1], 2)], r=round(p.r, 2), jets=[[round(float(v), 3) for v in q] for q in p.jets], veils=[[round(float(v), 2) for v in q] for q in p.veils])
        if p.style == "spout":
            d["pools"] = []
        elif p.style == "long":
            d["pools"] = [dict(y=round(p.pool, 2), line=[[round(float(a), 2), round(float(b), 2)] for a, b in ms.corners(shapely.convex_hull(j.poly).buffer(-p.wide * 0.8).simplify(0.1))])]
        else:
            d["pools"] = [dict(y=round(p.pool, 2), r=round(p.r - p.wide, 2))] + [dict(y=round(Y + 0.01, 2), r=round(R * 0.9, 2)) for R, Y in (p.bowls[:1] if p.style == "roman" else p.bowls)]
        out.append(d)
    return out

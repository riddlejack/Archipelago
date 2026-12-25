"""The great mosques of the Ottoman cities, which the map often knows only by an outline.

They were built to one idea, and what is measured of the famous ones gives the rule: a square hall and as wide a court before it, the hall
toward Mecca; a dome half as wide as the hall, its crown nearly as high as the hall is wide; under it half domes on two sides or
four, small domes in the corners, little towers that hold the corners down; all of it under lead; and thin minarets a quarter higher than
the hall is wide.
"""

from __future__ import annotations

import math

import numpy as np
import shapely
import shapely.ops

from . import masses as ms
from . import ornament as o
from . import roofs
from .ornament import BLANK, SHEET, TRIM

LEAST = 21.0  # a hall narrower than this has one dome on four walls (towers.mosque)


def qibla(lat: float, lon: float) -> float:
    """The bearing of Mecca."""
    a, b, d = math.radians(lat), math.radians(21.4225), math.radians(39.8262 - lon)
    return math.degrees(math.atan2(math.sin(d), math.cos(a) * math.tan(b) - math.sin(a) * math.cos(d))) % 360


def lay(poly, bearing: float | None):
    """Its hall and its court: (middle of the hall, the way to Mecca, the hall's width, the court's depth)."""
    ang, L, W = roofs.principal(poly)
    r = np.array(shapely.minimum_rotated_rectangle(poly).exterior.coords)[:4]
    mid = r.mean(0)
    d = np.array([math.cos(ang), math.sin(ang)])
    e = np.array([-d[1], d[0]])
    span = lambda v: np.ptp(r @ v)
    L, W = span(d), span(e)
    if W > L:
        d, e, L, W = e, d, W, L
    to = np.array([math.sin(math.radians(bearing)), -math.cos(math.radians(bearing))]) if bearing is not None else np.array([0.0, 1.0])
    if L < 1.35 * W:  # no court: any side may be the one toward Mecca
        d = max((d, -d, e, -e), key=lambda v: float(v @ to))
        return mid, d, min(L, W), 0.0
    d = d if float(d @ to) > 0 else -d
    return mid + d * (L - W) / 2, d, W, L - W


def naves(j, M, look):
    """The mosques of Morocco: no dome to be seen from the street, but low plain walls, narrow aisles side by side, each under its own pitched roof of
    tiles, a court open to the sky in the half away from Mecca, and one thick square minaret, five times as high as it is wide."""
    from . import churches, towers
    g, A = j.ground, j.poly.area
    c, d, wide, court = lay(j.poly, j.tags.get("qibla"))
    e = np.array([-d[1], d[0]])
    u, v = ((np.array(j.poly.exterior.coords)[:, :2] - c) @ q for q in (d, e))
    at = lambda a, b: (float(c[0] + d[0] * a + e[0] * b), float(c[1] + d[1] * a + e[1] * b))
    told = towers.mapped(j)
    H = float(np.clip(3.6 + .07 * math.sqrt(A), 4.0, 7.0))
    n = max(1, round(float(np.ptp(v)) / 5.6))
    w = float(np.ptp(v)) / n
    ground = j.poly
    if A > 500 and n >= 5:  # the court
        k = max(1, round(n * .22))
        mid = v.min() + w * n / 2 + (0 if n % 2 else w / 2)
        half = w * (k + .5) if n % 2 else w * k
        a0 = u.min() + .16 * np.ptp(u)
        ground = ground.difference(shapely.Polygon([at(a0, mid - half), at(a0 + .34 * np.ptp(u), mid - half), at(a0 + .34 * np.ptp(u), mid + half), at(a0, mid + half)]))
    T, turn = [], math.atan2(d[1], d[0])
    for i in range(n):
        y0, y1 = v.min() + i * w, v.min() + (i + 1) * w
        strip = shapely.Polygon([at(u.min() - 1, y0), at(u.max() + 1, y0), at(u.max() + 1, y1), at(u.min() - 1, y1)])
        for q in roofs._parts(ground.intersection(strip), 2):
            T.append(ms.gable(q, j.base - .4, g + H, .27 * w, turn))
    E = ms.outline_edges(j)
    for m in T:
        S = ms.sides(j, T, m, E, M, BLANK)
        ms.roof(j, M, m, .12, j.near)
        for q in S:
            if j.near and not q.party and q.L > 2.2 and q.eave - q.low > 2.5:
                churches.row_of(M, q, look, m)
    top = max(m.peak for m in T)
    if A > 90:
        h = float(np.clip(told if told and told > 1.7 * H else .5 * math.sqrt(A) + 8, 11, 60))
        r = float(np.clip(h * .1, 1.3, 6.2))
        q = min(ms.corners(shapely.minimum_rotated_rectangle(j.poly)), key=lambda p: float((np.array(p) - c) @ d) + .1 * float((np.array(p) - c) @ e))
        p = shapely.ops.nearest_points(j.poly.buffer(-r * 1.2) if A > 40 * r * r / 4 else j.poly.centroid, shapely.Point(q))[0]
        towers.minaret(j, M, look, None, (p.x, p.y), h, r)
        top = max(top, g + h)
    return top, False, False


def fits(j) -> bool:
    return j.laser is None and not j.tags.get("parts") and lay(j.poly, None)[2] >= LEAST and j.poly.area > 0.55 * shapely.minimum_rotated_rectangle(j.poly).area


def _lead(M, poly, y):
    for t in roofs.triangles(poly):
        a = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1])
        M.face([(x, y, z) for x, z in (t if a < 0 else t[::-1])], (0.0, 1.0, 0.0), SHEET)


def raise_mosque(j, M, look, rng):
    from . import churches, towers
    g, near = j.ground, j.near
    c, d, s, court = lay(j.poly, j.tags.get("qibla"))
    e = np.array([-d[1], d[0]])
    at = lambda u, v: (float(c[0] + d[0] * u + e[0] * v), float(c[1] + d[1] * u + e[1] * v))
    told = towers.mapped(j)
    k = float(np.clip(told / (0.89 * s), 0.8, 1.2)) if told and told < 1.12 * s else 1.0  # what the map calls its height may be a minaret's
    Y = lambda f: g + f * s * k
    box = lambda u0, u1, v0, v1: shapely.Polygon([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)])
    four = court and s > 50 or s > 30 and rng.random() < 0.6
    R = 0.225 * s
    base = j.base - 0.4

    hall = roofs._parts(j.poly.intersection(box(-s / 2, s * 0.6, -s, s)), 9) or [box(-s / 2, s / 2, -s / 2, s / 2)]
    A = [ms.flat(q, base, Y(0.28), role="hall") for q in hall]
    A.append(ms.flat(box(-0.42 * s, 0.42 * s, -0.42 * s, 0.42 * s), Y(0.27), Y(0.405), role="tier"))
    b = R * 1.1
    A.append(ms.flat(box(-b, b, -b, b), Y(0.39), Y(0.615), role="block"))
    if court:
        t = float(np.clip(0.115 * s, 3.4, 7.0))  # the walk round the court
        out = shapely.unary_union(roofs._parts(j.poly.intersection(box(-s / 2 - court - 9, -s / 2, -s, s)), 9) or [box(-s / 2 - court, -s / 2, -s / 2, s / 2)])
        u0, u1, w = -s / 2 - court + t, -s / 2 - t, s / 2 - t
        walk = [q for q in roofs._parts(out.difference(box(u0, u1, -w, w)), 9)]
        A += [ms.flat(q, base, Y(0.165), role="walk") for q in walk]
    E = ms.outline_edges(j)
    for m in A:
        S = ms.sides(j, A, m, E, M, BLANK)
        _lead(M, m.poly, m.eave)
        for q in S:
            if q.party or q.L < 2.4 or q.eave - q.low < 2:
                continue
            if m.role == "walk" and out.contains(shapely.Point(o.at(q.a, q.d, q.L / 2, 1.0)).buffer(0.2)) and q.L > 2 * t:  # arches onto the court
                n = max(3, round(q.L / t))
                for i in range(n):
                    o.opening(M, q.a, q.d, (i + 0.5) * q.L / n, q.L / n * 0.74, g + 0.1, g + (q.eave - g) * 0.8, 3, frame=0.22, fine=near, sill=False)
                continue
            churches.row_of(M, q, look, m)
            if near or m.role != "walk":
                o.cornice(M, [q.a, o.at(q.a, q.d, q.L)], q.eave + 0.05, 0.5, 0.4)

    def dome(p, r, y0, y1, rise, windows=0, tip=True):
        n = o.sides_for(r, near)
        if windows and y1 - y0 > 1:
            o.drum(M, p, r, y0, y1, windows, near)
        else:
            o.lathe(M, p, [(r, y0), (r, y1)], n, TRIM)
        o.lathe(M, p, o.dome_profile(r * 0.99, y1, rise, 9 if r > 5 else 5), n, SHEET)
        if tip and (near or r > 0.1 * s):
            towers.crescent(M, p, y1 + rise - 0.1, r * 0.2 + 0.7, tuple(d))

    # the half domes are whole ones, their other half inside the block that carries the great dome
    ways = [(1, 0), (-1, 0)] + ([(0, 1), (0, -1)] if four else [])
    for a, q in ways:
        p = at(a * b, q * b)
        dome(p, 0.2 * s, Y(0.40), Y(0.45), 0.135 * s * k, 14, tip=False)
        for z in (-1, 1):  # and each leans on two small ones
            u, v = a * (b + 0.135 * s) + abs(q) * z * 0.145 * s, q * (b + 0.135 * s) + abs(a) * z * 0.145 * s
            dome(at(u, v), 0.085 * s, Y(0.36), Y(0.41), 0.065 * s * k, tip=False)
    for a in (-1, 1):
        for q in (-1, 1):
            dome(at(a * 0.335 * s, q * 0.335 * s), 0.075 * s, Y(0.40), Y(0.43), 0.06 * s * k)
            p = at(a * b, q * b)  # the little towers on the block's corners
            r = 0.042 * s
            o.slab(M, o.ngon(p, r, 8, math.atan2(d[1], d[0]) + math.pi / 8), Y(0.39), Y(0.665), BLANK)
            o.lathe(M, p, [(r * 1.12, Y(0.66)), (r * 1.12, Y(0.67)), *o.dome_profile(r * 1.02, Y(0.67), r * 0.95, 5)], 10 if near else 8, SHEET)
        if not four:  # a stair of small domes down the open sides
            for x in (-1, 0, 1):
                dome(at(x * 0.2 * s, a * 0.335 * s), 0.075 * s, Y(0.40), Y(0.43), 0.06 * s * k, tip=False)
    dome(at(0, 0), R, Y(0.61), Y(0.69), 0.2 * s * k, 24)

    if court:
        y, r = Y(0.165), t * 0.43
        for line in ([at(u, x * (s / 2 - t / 2)) for x in (-1, 1) for u in np.linspace(-s / 2 - court + t / 2, -s / 2 - t / 2, max(3, round(court / t)))]
                     + [at(u, v) for u in (-s / 2 - court + t / 2, -s / 2 - t / 2) for v in np.linspace(-s / 2 + 1.5 * t, s / 2 - 1.5 * t, max(3, round(s / t) - 2))]):
            if out.contains(shapely.Point(line)):
                dome(line, r, y - 0.1, y + 0.35, r * 0.72, tip=False)
        p = at((u0 + u1) / 2, 0)  # where one washes
        r = 0.05 * s
        o.slab(M, o.ngon(p, r, 8), g - 0.4, g + r * 1.3, BLANK)
        o.lathe(M, p, [(r * 1.5, g + r * 1.3), (r * 1.5, g + r * 1.42), *o.dome_profile(r * 1.02, g + r * 1.5, r * 0.8, 6)], 16, SHEET)
        a = o.at(at(-s / 2 - court, 0), tuple(-e), -2.2)
        for u, side in ((-s / 2 - court, -1),):  # the great gate, higher than the walls
            q = box(u - 0.5, u + 1.6, -0.075 * s, 0.075 * s)
            m = ms.flat(q, base, Y(0.235))
            for w1 in ms.sides(j, [m], m, None, M, TRIM):
                if float(np.dot(o.out(w1.d), -d)) > 0.9:
                    o.door(M, w1.a, w1.d, w1.L / 2, w1.L * 0.46, g + 0.3, (m.eave - g) * 0.72, 3, steps=3, y_ground=j.base, fine=near)
            _lead(M, q, m.eave)
    H = max(told or 0, 1.28 * s)
    r = float(np.clip(0.028 * H, 0.9, 2.1))
    spots = [(-s / 2 - r * 0.4, x * (s / 2 + r * 0.2), 1.0) for x in (-1, 1)]
    if court and j.poly.area > 4600:
        spots += [(-s / 2 - court + r, x * (s / 2 - r), 0.76) for x in (-1, 1)]
    elif not court and s > 40:
        spots += [(s / 2, x * s / 2, 1.0) for x in (-1, 1)]
    for u, v, f in spots:
        towers.minaret(j, M, look, rng, at(u, v), H * f, r * (0.92 if f < 1 else 1))
    return g + H, False, False

"""The palaces and monasteries of Tibet and round it: walls that lean inward, white below and dark red where the holy rooms are, black round every window,
a band of maroon brushwood under the edge of a flat roof, and small gilded roofs on top.

The map gives one outline over a whole hillside (the Potala's is 370 metres long, and its ground falls 67 from the back to the front) and no height. Such a house
has no floor plan that one could lift up whole: it is a crowd of blocks, each of which stands on its own piece of the slope and carries its own flat roof. So the
outline is cut into pieces along and across, every piece rises from the ground at its foot to a few floors over the highest ground it covers, and the pieces in
the middle at the back, which stand highest anyway, are the red ones."""

from __future__ import annotations

import hashlib
import math
import re

import numpy as np
import shapely

from . import ornament as o
from .ornament import ACCENT, BLANK, GILT, HOLE, TIMBER, TRIM

NAME = re.compile(r"(宫|宮|寺|庙|廟|拉康)(?=[\s)）]|$)|ཕོ་བྲང|དགོན|རྫོང|གཙུག|gomp?a\b|gonpa|monaster|\bdzong\b|\bpalace\b|podrang|lhakhang", re.I)
STOREY, LEAN = 3.9, .115  # metres, and metres inward for each one up
BLOCK = (31.0, 27.0)  # metres of a piece along the slope and across it


def here(w) -> bool:
    """Whether people build that way there."""
    place = getattr(w, "place", None) or {}
    cc, lat, lon = place.get("cc") or "", w.frame.lat, w.frame.lon
    return cc == "BT" or place.get("rc") == "CN-XZ" or cc == "CN" and 27.5 < lat < 38.5 and lon < 102.8 or cc == "IN" and 31.8 < lat < 35.6 and 75.9 < lon < 79.6 or cc == "NP" and lat > 28.6 and lon < 84.6


def _grid(poly) -> list[tuple]:
    """The outline in pieces: (piece, how far along from the middle -1..1, how far across from the middle -1..1)."""
    from . import roofs
    ang, L, W = roofs.principal(shapely.minimum_rotated_rectangle(poly))
    d = np.array([math.cos(ang), math.sin(ang)])
    n = np.array([-d[1], d[0]])
    c = np.array(shapely.minimum_rotated_rectangle(poly).centroid.coords[0])
    rng = np.random.default_rng(int(abs(c[0]) * 7 + abs(c[1]) * 13))
    cuts = lambda l, s: np.r_[-l / 2 - 1, (np.arange(1, k := max(1, round(l / s))) / k - .5) * l + rng.uniform(-.16, .16, max(k - 1, 0)) * l / k, l / 2 + 1]
    out, U, Z = [], cuts(L, BLOCK[0]), cuts(W, BLOCK[1])
    for a, b in zip(U, U[1:]):
        for e, f in zip(Z, Z[1:]):
            box = shapely.Polygon([c + d * u + n * v for u, v in ((a, e), (b, e), (b, f), (a, f))])
            for q in shapely.get_parts(shapely.make_valid(poly.intersection(box))):
                if q.geom_type == "Polygon" and q.area > 4:
                    out.append((q, (a + b) / L, (e + f) / max(W, 1)))
    # what is left of a piece at the edge of the outline goes to its neighbor
    big = [r for r in out if r[0].area > 170 and min(shapely.minimum_rotated_rectangle(r[0]).area / max(r[0].area, 1), 9) < 3] or [max(out, key=lambda r: r[0].area)]
    left = [r for r in out if not any(r is b for b in big)]
    held = [[r[0]] for r in big]
    for q, *_ in left:
        near = [q.buffer(.05).intersection(b[0]).area for b in big]
        k = int(np.argmax(near)) if max(near) > 0 else int(np.argmin([q.distance(b[0]) for b in big]))
        held[k].append(q)
    out = []
    for r, parts in zip(big, held):
        whole = shapely.make_valid(shapely.union_all([p.buffer(.03, join_style="mitre") for p in parts])).simplify(.5)
        whole = max(shapely.get_parts(whole), key=lambda g: g.area)
        out.append((shapely.Polygon(whole.exterior), *r[1:]))
    return out


def _core(w, poly) -> tuple | None:
    """The red palace of the greatest of them: one block in the middle against the crest, wider than high, and the white one it stands behind. (red, front, the rest, along, down)"""
    from . import roofs
    rect = shapely.minimum_rotated_rectangle(poly)
    ang, L, W = roofs.principal(rect)
    if poly.area < 7000 or W < 45:
        return None
    d, c = np.array([math.cos(ang), math.sin(ang)]), np.array(rect.centroid.coords[0])
    n = np.array([-d[1], d[0]])
    u, v = (q.ravel() for q in np.meshgrid(np.linspace(-.3, .3, 9) * L, np.linspace(-.5, .5, 13) * W))
    y = w.height(*(c + d * u[:, None] + n * v[:, None]).T)
    if np.polyfit(v, y, 1)[0] > 0:  # n points down the slope
        n = -n
    half, over = min(.2 * L, 39.0), 1e3
    box = lambda v0, v1: shapely.Polygon([c + d * a + n * b for a, b in ((-half, v0), (half, v0), (half, v1), (-half, v1))])
    whole = poly.intersection(box(-over, over))
    lo = min(float((np.array(q) - c) @ n) for q in shapely.get_coordinates(whole))
    hi = max(float((np.array(q) - c) @ n) for q in shapely.get_coordinates(whole))
    cut = lo + .6 * (hi - lo)
    one = lambda g: max((q for q in shapely.get_parts(shapely.make_valid(g)) if q.geom_type == "Polygon"), key=lambda q: q.area, default=None)
    strip = lambda u0, u1, v1: shapely.Polygon([c + d * a + n * b for a, b in ((u0, -over), (u1, -over), (u1, v1), (u0, v1))])
    # its face in three depths: a bay in the middle that stands forward, a step back on each side of it, and the two ends further back still
    bays = shapely.union_all([strip(-.36 * half, .36 * half, cut + 3.0), strip(-.74 * half, .74 * half, cut), strip(-half, half, cut - 2.6)])
    red = one(poly.intersection(bays))
    front = one(poly.intersection(box(-over, over)).difference(bays)) if red is not None else None
    if red is None or front is None or red.area < 900 or front.area < 200:
        return None
    rest = [q for q in shapely.get_parts(shapely.make_valid(poly.difference(box(-over, over).buffer(.01)))) if q.geom_type == "Polygon" and q.area > 60]
    return red, front, rest, (c, d, L), n


def _stair(w, poly, core, crest: float) -> list[dict]:
    """The great stairs before its face, two flights to each side: from the foot of the hill outward and up across the slope, and back in to a door in the white wall.
    They lie on the hill: where the ground bulges over the straight line the steps go over it."""
    c, d, L = core[3]
    n, out = core[4], []
    face = max(float((np.array(q) - c) @ n) for q in shapely.get_coordinates(core[1]))
    down = np.arange(12, 76, 3.0)
    drop = w.height(*(c + n * (face + down)[:, None]).T)
    foot = float(down[int(np.argmax(drop < drop.min() + 1.5))])
    rise = float(np.ravel(w.height(*(c + n * (face + 4))))[0]) - float(drop.min())
    if rise < 8:
        return []
    run = min(rise / 2 / .40, .36 * L)
    f = np.linspace(0, 1, 25)
    for s in (1, -1):
        way, y = [(.05, foot), (1.0, foot * .5), (.30, 4.6)], None
        for (a, u), (b, v) in zip(way, way[1:]):
            p, q = c + d * s * run * a + n * (face + u), c + d * s * run * b + n * (face + v)
            e = (q - p) / np.hypot(*(q - p))
            m = np.array([-e[1], e[0]])
            m = m if m @ n > 0 else -m
            lie = np.max([w.height(*(p + (q - p) * f[:, None] + m * k).T) for k in (-3.5, 0, 3.5)], 0) + .5
            y0 = float(lie[0]) if y is None else y
            y1 = max(float(lie[-1]), y0 + 3)
            up = np.maximum.accumulate(np.maximum(y0 + (y1 - y0) * f, np.where((f > .06) & (f < .94), lie, -1e9)))
            y = float(up[-1])
            out.append(dict(a=p - m * 3.5, b=q - m * 3.5, n=m, wide=7.0, y0=y0, y1=y, up=up, door=None if v > 5 else n))
    return out


def mark(w, raw: list) -> int:
    """Put the pieces of each such house in the place of its outline in `raw` [(tags, outline, near, ...)]."""
    if not here(w):
        return 0
    from .eastern import FREE, NEW
    found = 0
    for i in range(len(raw) - 1, -1, -1):
        p, poly, near, *rest = raw[i]
        name = p.get("name") or ""
        if not near or p.get("part") or p.get("parts") or poly.area < 260 or p.get("class") not in FREE | {"castle", "religious"} or not NAME.search(name) or NEW.search(name):
            continue
        core, new = _core(w, poly), []
        if core:
            (c, d, L), pieces = core[3], [(core[0], 0.0, 0.0), (core[1], 0.0, 1.0)]
            pieces += [(q, float((np.array(q.centroid.coords[0]) - c) @ d) / L * 2, v) for part in core[2] for q, _, v in _grid(part)]
        else:
            pieces = _grid(poly)
        ground = []
        for q, *_ in pieces:
            x0, z0, x1, z1 = q.bounds
            X, Z = (v.ravel() for v in np.meshgrid(np.linspace(x0, x1, 9), np.linspace(z0, z1, 9)))
            on = shapely.contains_xy(q.buffer(.5), X, Z)
            edge = shapely.get_coordinates(q)
            ground.append(np.r_[w.height(X[on], Z[on]), w.height(edge[:, 0], edge[:, 1])])
        crest = max(float(np.quantile(g, .9)) for g in ground)
        most = float(np.clip(1.5 + math.sqrt(poly.area) / 23, 2.4, 7.5))  # floors over the crest in the middle
        rank = sorted(range(len(pieces)), key=lambda k: abs(pieces[k][1]) * 1.6 - (float(np.quantile(ground[k], .9)) - crest) / 24)
        red, tops = {0} if core else set(rank[:max(1, round(.22 * len(pieces)))]), []
        rank = [0] if core else rank
        for k, ((q, u, v), g) in enumerate(zip(pieces, ground)):
            seed = int(hashlib.sha1(f"{p['id']}/{k}".encode()).hexdigest()[:8], 16)
            low, high = float(g.min()), float(np.quantile(g, .9))
            floors = most * (1 - .55 * min(abs(u), 1)) + (2.5 if k in red else 0) + (seed % 3 - 1) * .5
            top = high + STOREY * max(round(floors * 2) / 2, 2)
            top = min(top, crest + STOREY * (most + (2.5 if k in red else .5)))
            if core and k < 2:
                top = crest + STOREY * (1.5 if k else 8.2)  # seven rows of red windows over the white wall before them
            tops.append(top)
            coat = dict(walls=("#7d2f26", "#76291f") if k in red else ("#e9e4d8", "#e4ded0", "#ece8de"), posts="#5b231c", stone="#ddd6c6", roof=("#c8973a", "#c08f34"))
            hall = {**coat, "dzong": True, "great": k == rank[0], "height": top - low, "red": k in red, "outer": poly, "crown": k in red and q.area > 260, "span": high - low}
            new.append(({**{a: b for a, b in p.items() if a not in ("height", "num_floors", "roof_shape", "roof_height", "min_height")}, "id": p["id"] if k == rank[0] else f"{p['id']}/{k}", "class": "temple",
                         "eastern": hall, "stands": low, "height": top - low, "name": p.get("name") if k == rank[0] else None}, q, near, *rest))
        for r in new:  # each knows how high the others stand, for its windows look out over their roofs
            r[0]["eastern"]["round"] = [(q[1], t) for q, t in zip(new, tops)]
        if core:
            legs = _stair(w, poly, core, crest)
            for k, t in enumerate(legs):
                a, b, m = t["a"], t["b"], t["n"] * t["wide"]
                foot = shapely.Polygon([a, b, b + m, a + m])
                low = float(w.height(*np.array(foot.exterior.coords).T).min())
                new.append(({"id": f"{p['id']}/s{k}", "class": "temple", "height": t["y1"] - low, "stands": low, "name": None,
                             "eastern": {**{q: new[1][0]["eastern"][q] for q in ("walls", "posts", "stone", "roof")}, "dzong": True, "great": False, "height": t["y1"] - low, "leg": t}}, foot, near, *rest))
        raw[i:i + 1] = new
        found += 1
    if found:
        w.note("palaces and monasteries of Tibet", "estimated", "Overture buildings, by their names", f"{found} outlines in blocks down the slope; heights from floors over the ground each block covers")
    return found


def _drawn_in(P: np.ndarray, by: np.ndarray) -> np.ndarray:
    """The corners of an outline whose edge i (from corner i on) moves inward by[i] metres."""
    n, out = len(P), P.copy()
    d = np.roll(P, -1, 0) - P
    d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
    inn = -np.column_stack([-d[:, 1], d[:, 0]])  # (corners run so that ornament.out points away from the house)
    for i in range(n):
        h = i - 1
        det = d[h][0] * d[i][1] - d[h][1] * d[i][0]
        a, b = P[i] + inn[h] * by[h], P[i] + inn[i] * by[i]
        if abs(det) < .2:
            out[i] = (a + b) / 2
        else:
            t = ((b - a)[0] * d[i][1] - (b - a)[1] * d[i][0]) / det
            out[i] = a + d[h] * np.clip(t, -6, 6)
    return out


def raise_block(j, M, rng) -> tuple[float, bool, bool]:
    """One block. (top, whether the laser was used, nothing else to be put on it)"""
    from . import masses as ms
    from . import towers
    hall, near = j.tags["eastern"], j.near
    if "leg" in hall:
        return _flight(j, M, hall["leg"])
    y0, T = j.ground - .8, j.ground + hall["height"]
    P = np.array(ms.corners(j.poly.simplify(.4)), float)[:, :2]
    n, H = len(P), T - y0
    mid = (P + np.roll(P, -1, 0)) / 2
    side = np.roll(P, -1, 0) - P
    side = np.column_stack([-side[:, 1], side[:, 0]]) / np.maximum(np.hypot(*side.T), 1e-6)[:, None]
    over = np.array([max((t for q, t in hall["round"] if q.contains(shapely.Point(m + n_ * .8))), default=-1e9) for m, n_ in zip(mid, side)])  # the roof before each side
    free = shapely.distance(shapely.points(mid), hall["outer"].exterior) < .8  # which sides look out
    lean = np.where(free, min(LEAN * H, 5.0), .02)
    Q = _drawn_in(P, lean)
    if not shapely.Polygon(Q).is_valid or shapely.Polygon(Q).area < .35 * j.poly.area:
        Q = P.copy()
    c = np.r_[P.mean(0)]
    white = "red" not in hall or not hall["red"]
    for i in range(n):
        k = (i + 1) % n
        a, b, a1, b1 = P[i], P[k], Q[i], Q[k]
        o.pane(M, [(a[0], y0, a[1]), (b[0], y0, b[1]), (b1[0], T, b1[1]), (a1[0], T, a1[1])], BLANK, (c[0], y0 - 10, c[1]))
        l = float(np.hypot(*(b1 - a1)))
        if l < 1.2:
            continue
        d = (b1 - a1) / l
        m = np.array(o.out(d))

        def at(u, h, k_=0.0):
            """u from 0 to 1 along the wall at height h, k_ metres out from its slanting face."""
            f = (h - y0) / H
            q = (a + (b - a) * u) * (1 - f) + (a1 + (b1 - a1) * u) * f + m * k_
            return float(q[0]), float(h), float(q[1])

        def sheet(u0, u1, h0, h1, k_, kind, wide=0.0):
            o.pane(M, [at(u0 - wide, h0, k_), at(u1 + wide, h0, k_), at(u1, h1, k_), at(u0, h1, k_)], kind, (c[0], h0 - 10, c[1]))
        # the brushwood under the roof's edge, between two pale lines, and gilded disks on it
        sheet(0, 1, T - 2.05, T - .5, .05, ACCENT)
        for h, deep in ((T - 2.2, .16), (T - .48, .3)):
            M.ledge(at(0, h)[::2], at(1, h)[::2], h, h + (.16 if deep < .2 else .5), deep, kind=TRIM if white or deep < .2 else ACCENT, ends=True)
        if over[i] > T - 3:
            continue
        if near and (white or hall["great"]):
            for u in (np.arange(max(1, round(l / 4.6))) + .5) / max(1, round(l / 4.6)):
                sheet(u - .3 / l, u + .3 / l, T - 1.6, T - 1.0, .1, GILT)
        foot = max(float(j.ground) + 3.2, over[i] + .4)
        rows = int(np.clip((T - 2.4 - foot) / STOREY, 1, 7 if not white else 4))  # two rows of windows, two of slits, and under them more than half the wall is blank
        m_ = max(1, round(l / (3.5 if white else 4.1)))
        mid_ = {m_ // 2, (m_ - 1) // 2} if not white and hall["great"] and m_ > 5 else set()  # wooden balconies one over the other down the middle
        for r in range(rows):
            h0 = T - 2.4 - STOREY * (r + 1) + .75
            slit = r >= (2 if white else 5) and (white or over[i] < -1e8)  # low down there are stores behind it: a slit here and there
            for v in range(m_):
                if slit and (v + r + j.seed) % 3:
                    continue
                u, wide, tall = (v + .5) / m_, (.22 if slit else .62) / l, 1.1 if slit else 2.05
                if v in mid_:
                    wide = 1.45 / l
                    if near:
                        x0, x1 = at(u - wide - .2 / l, h0)[::2], at(u + wide + .2 / l, h0)[::2]
                        M.ledge(x0, x1, h0 - .25, h0 + .7, .75, kind=TIMBER, ends=True)
                elif r == 0 and hall["great"] and m_ > 2:
                    wide *= 1.5
                sheet(u - wide - .2 / l, u + wide + .2 / l, h0 - .2, h0 + tall + .16, .03, TIMBER, wide=.16 / l)
                kx, ky = min(max(round(2 * wide * l * 4), 1), 31), max(round(tall), 1)  # (how wide and high it is, as ornament.opening tells the page)
                M.face([at(u - wide, h0, .06), at(u + wide, h0, .06), at(u + wide, h0 + tall, .06), at(u - wide, h0 + tall, .06)], (float(m[0]), 0.0, float(m[1])), HOLE,
                       [(kx * 20 + x * kx / 4, ky * 32 + y * ky) for x, y in ((0, 0), (1, 0), (1, 1), (0, 1))])
                if near and not slit:
                    x, y, z = at(u, h0 + tall + .16)
                    M.ledge(at(u - wide - .3 / l, y)[::2], at(u + wide + .3 / l, y)[::2], y, y + .14, .42, kind=TRIM, ends=True)
    M.level([tuple(q) for q in Q], T - .05, TRIM)
    top = T
    if hall["crown"]:  # the roof over a tomb or a chapel
        from . import roofs
        g = shapely.minimum_rotated_rectangle(shapely.Polygon(Q).buffer(-3.0))
        if not g.is_empty and g.area > 40:
            ang, L, W = roofs.principal(g)
            d, q = np.array([math.cos(ang), math.sin(ang)]), (g.centroid.x, g.centroid.y)
            some = [(0, 0, min(L * .62, 17), min(W * .62, 10))]
            if hall["great"] and L > 40:  # a tomb has its own roof each, and there is a row of them, no two alike
                some = [(-.34, .16, 9.5, 7.5), (-.13, -.18, 12.5, 9), (.12, .10, 15, 10), (.35, -.12, 10, 8)]
            for u, v, a, b in some:
                box = o.square((q[0] + d[0] * u * L - d[1] * v * W, q[1] + d[1] * u * L + d[0] * v * W), d, a / 2, b / 2)
                o.slab(M, box, T - .1, T + 3.0, ACCENT)
                top = max(top, towers.irimoya(j, M, box, T + 2.9, .62, near))
    if near and (hall["red"] or hall["great"]):  # banners of gilded brass at the corners
        for q in Q[:: max(1, n // 4)]:
            e = np.array(shapely.Polygon(Q).centroid.coords[0]) - q
            q = q + e / max(np.hypot(*e), 1) * 1.1
            o.lathe(M, tuple(q), [(.42, T), (.42, T + 1.5), (.55, T + 1.6), (.3, T + 1.8), (.12, T + 2.3), (0, T + 2.7)], 10, GILT, crease=.8)
    return float(top), False, True


def _flight(j, M, t: dict) -> tuple[float, bool, bool]:
    """One flight of the great stairs: broad steps between two white parapets that climb in steps of their own under a dark red coping, on a wall that reaches the ground."""
    a, b, n, wide = np.asarray(t["a"], float), np.asarray(t["b"], float), np.asarray(t["n"], float), t["wide"]
    y0, l = j.ground - 1.0, float(np.hypot(*(b - a)))
    d, up = (b - a) / l, np.asarray(t["up"], float)
    many = max(3, round(l / (2.6 if j.near else 7)))
    f, e = np.linspace(0, 1, many + 1), n * wide
    for u, v in zip(f, f[1:]):
        p, q = a + (b - a) * u, a + (b - a) * v
        lo, hi = np.interp((u, v), np.linspace(0, 1, len(up)), up)
        steps = max(1, min(round((hi - lo) / .17), 12)) if j.near else 1
        for k in range(steps):  # each step its tread and its riser
            x0, x1, y = p + (q - p) * k / steps, p + (q - p) * (k + 1) / steps, lo + (hi - lo) * (k + 1) / steps
            o.pane(M, [(x0[0], y, x0[1]), (x1[0], y, x1[1]), (x1[0] + e[0], y, x1[1] + e[1]), (x0[0] + e[0], y, x0[1] + e[1])], TRIM, (x0[0], y - 9, x0[1]))
            r = lo + (hi - lo) * k / steps
            o.pane(M, [(x0[0], r, x0[1]), (x0[0] + e[0], r, x0[1] + e[1]), (x0[0] + e[0], y, x0[1] + e[1]), (x0[0], y, x0[1])], TRIM, (x1[0], r, x1[1]))
        for k in (0.0, wide - .6):
            o.slab(M, [p + n * k, q + n * k, q + n * (k + .6), p + n * (k + .6)], y0, hi + 1.0, BLANK)
            if j.near:
                o.slab(M, [p + n * (k - .1), q + n * (k - .1), q + n * (k + .7), p + n * (k + .7)], hi + 1.0, hi + 1.22, ACCENT)
    y = float(up[-1])  # the landing at its top
    o.slab(M, [b, b + d * 6, b + d * 6 + e, b + e], y0, y, BLANK, TRIM)
    if t["door"] is None:
        for q in ([b + d * 5.4, b + d * 6, b + d * 6 + e, b + d * 5.4 + e], [b - d * .5 + n * (wide - .6), b + d * 6 + n * (wide - .6), b + d * 6 + e, b - d * .5 + e]):
            o.slab(M, q, y - .2, y + 1.0, BLANK)
    else:  # a gatehouse against the wall, with a dark door in it that looks out over the landing
        m = np.asarray(t["door"], float)
        s = np.array([-m[1], m[0]])
        q = b + d * 3 + e / 2
        at = lambda x, z: q + s * x + m * z
        o.slab(M, [at(-4.6, -12), at(4.6, -12), at(4.6, -1.2), at(-4.6, -1.2)], y0, y + 6.6, BLANK, TRIM)
        o.slab(M, [at(-4.8, -12), at(4.8, -12), at(4.8, -1.0), at(-4.8, -1.0)], y + 5.6, y + 6.9, ACCENT)
        for x, h, k, kind in ((2.0, 4.4, -1.1, TIMBER), (1.45, 3.7, -1.0, HOLE)):
            pts = [at(-x, k), at(x, k)]
            quad = [(pts[0][0], y, pts[0][1]), (pts[1][0], y, pts[1][1]), (pts[1][0], y + h, pts[1][1]), (pts[0][0], y + h, pts[0][1])]
            if kind == HOLE:
                M.face(quad, (float(m[0]), 0.0, float(m[1])), HOLE, [(0, 0), (20, 0), (20, 32), (0, 32)])
            else:
                o.pane(M, quad, kind, (q[0] - m[0] * 9, y, q[1] - m[1] * 9))
    return y + 1.7, False, True

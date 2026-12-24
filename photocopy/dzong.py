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
    red, front = one(poly.intersection(box(-over, cut))), one(poly.intersection(box(cut, over)))
    if red is None or front is None or red.area < 900 or front.area < 200:
        return None
    rest = [q for q in shapely.get_parts(shapely.make_valid(poly.difference(box(-over, over).buffer(.01)))) if q.geom_type == "Polygon" and q.area > 60]
    return red, front, rest, (c, d, L), n


def _stair(w, poly, core, crest: float) -> list[dict]:
    """The great stairs before its face: from the foot of the hill one flight to each side along the walls, and a second that turns back above it, all between white parapets."""
    c, d, L = core[3]
    n, out = core[4], []
    face = max(float((np.array(q) - c) @ n) for q in shapely.get_coordinates(core[1]))
    low = float(np.min(w.height(*(c + n * (face + 22)))))
    rise = min(crest - low, 46.0) * .46
    if rise < 5:
        return []
    run = min(rise / .36, .36 * L)
    for s in (1, -1):
        for k, (a, b, off) in enumerate(((.02, 1.0, 9.0), (1.0, .30, 1.0))):
            y0 = low - .3 + k * rise
            p, q = c + d * s * run * a + n * (face + off), c + d * s * run * b + n * (face + off)
            back = run * abs(b - a) / run
            out.append(dict(a=p, b=q, n=n, wide=8.0, y0=y0, y1=y0 + rise * back))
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
        mid_ = {m_ // 2, (m_ - 1) // 2} if not white and hall["great"] and m_ > 6 else set()  # wooden balconies one over the other down the middle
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
            L, W = min(L * .62, 17), min(W * .62, 10)
            box = o.square(q, d, L / 2, W / 2)
            o.slab(M, box, T - .1, T + 3.0, ACCENT)
            top = towers.irimoya(j, M, box, T + 2.9, .62, near)
    if near and (hall["red"] or hall["great"]):  # banners of gilded brass at the corners
        for q in Q[:: max(1, n // 4)]:
            e = np.array(shapely.Polygon(Q).centroid.coords[0]) - q
            q = q + e / max(np.hypot(*e), 1) * 1.1
            o.lathe(M, tuple(q), [(.42, T), (.42, T + 1.5), (.55, T + 1.6), (.3, T + 1.8), (.12, T + 2.3), (0, T + 2.7)], 10, GILT, crease=.8)
    return float(top), False, True


def _flight(j, M, t: dict) -> tuple[float, bool, bool]:
    """One flight of the great stairs: a white wall whose top climbs, broad steps on it, and on both edges a parapet that goes up in steps of its own."""
    a, b, n, wide = np.asarray(t["a"], float), np.asarray(t["b"], float), np.asarray(t["n"], float), t["wide"]
    y0, l = j.ground - 1.0, float(np.hypot(*(b - a)))
    many = max(3, round(l / (2.2 if j.near else 7)))
    f = np.linspace(0, 1, many + 1)
    for u, v in zip(f, f[1:]):
        p, q = a + (b - a) * u, a + (b - a) * v
        y = t["y0"] + (t["y1"] - t["y0"]) * (u + v) / 2
        o.slab(M, [p, q, q + n * wide, p + n * wide], y0, max(y, y0 + .3), BLANK, TRIM)
        for e in (0.0, wide - .7):
            o.slab(M, [p + n * e, q + n * e, q + n * (e + .7), p + n * (e + .7)], y - .2, y + 1.5, BLANK)
            if j.near:  # dark red coping
                o.slab(M, [p + n * (e - .08), q + n * (e - .08), q + n * (e + .78), p + n * (e + .78)], y + 1.5, y + 1.68, ACCENT)
    e = n * wide  # the landing at its top
    d = (b - a) / l
    o.slab(M, [b, b + d * 5, b + d * 5 + e, b + e], y0, t["y1"], BLANK, TRIM)
    return float(t["y1"]) + 1.7, False, True

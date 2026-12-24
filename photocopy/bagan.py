"""The temples of Bagan: two thousand of them of bare brick on a plain, built within 250 years, no two alike and all of one kind.

A block nearly square with a porch to the east, on it terraces that step back with a small stupa at each of their corners, and in the middle either a tower that
draws in like a bud (the sikhara that came from India) or a bell with a ringed cone. The stucco has gone from nearly all of them; a few that are in use are
kept white and their towers gilded. The map knows their outlines and says "temple", and rarely how high they are."""

from __future__ import annotations

import math
import re
import zlib

import numpy as np
import shapely

from . import ornament as o
from .ornament import BLANK, GILT, HOLE, TIMBER, TRIM

ZONE = (94.80, 21.06, 95.02, 21.26)  # the old city and the plain round it
HOLY = re.compile(r"temple|pagoda|stupa|zedi|ceti|pahto|\bh?paya|ph?aya|hpaya|\bgu\b|gyi\b|ဘုရား|စေတီ|ပုထိုး|ဂူ", re.I)
WHITE = re.compile(r"ananda(?! ok)|shwe ?zi ?gon|thatbyinnyu|gawdawpalin|bu ?hpaya|bu ?paya|lawkananda|dhamma ?yazika|အာနန္ဒာ", re.I)
BELL = re.compile(r"stupa|zedi|ceti|zigon|shwesandaw|mingala|dhamma ?yazika|lawkananda|b[uo] ?h?paya|စေတီ", re.I)
KINDS = {"temple", "shrine", "monument", "religious", "stupa", "pagoda", "ruins", "monastery"}
BUD = ((1.0, 0.0), (1.04, .10), (1.03, .24), (.97, .40), (.86, .56), (.70, .71), (.52, .83), (.38, .91), (.33, .94))  # (half its width, height) of the tower
BOLL = ((1.06, 0.0), (1.06, .03), (.98, .04), (.98, .08), (.90, .09), (.88, .14), (.80, .24), (.74, .33), (.62, .41), (.50, .45), (.50, .47), (.42, .48))  # and of the bell


def here(w) -> bool:
    place = getattr(w, "place", None) or {}
    return place.get("cc") == "MM" and ZONE[0] < w.frame.lon < ZONE[2] and ZONE[1] < w.frame.lat < ZONE[3]


def tall(r: float) -> float:
    """How high such a temple goes over a block 2 r wide (Ananda 51 m over 53, That-byin-nyu 61 over 43, the small ones about as high again as they are wide)."""
    return 3.0 + 2.25 * r if r < 12 else 30.0 + 1.6 * (r - 12)


def mark(w, raw: list) -> int:
    if not here(w):
        return 0
    found = 0
    for i, (p, poly, *rest) in enumerate(raw):
        name = p.get("name") or ""
        if p.get("part") or not 9 < poly.area < 9000 or re.search(r"museum|hotel|school|tower|resort|monaster|kyaung", name, re.I) and not HOLY.search(name):
            continue
        box = shapely.minimum_rotated_rectangle(poly)
        if not (HOLY.search(name) or p.get("class") in KINDS or p.get("subtype") == "religious") or poly.area < .4 * box.area:
            continue
        seed, white = zlib.crc32(str(p.get("id")).encode()), bool(WHITE.search(name))
        circle = shapely.maximum_inscribed_circle(poly, tolerance=.3)
        r = circle.length
        h = float(p.get("height") or 0)
        h = h if h > 1.5 * r else tall(r) * (.92 + .16 * (seed % 97) / 97)
        bell = bool(BELL.search(name)) or not re.search("temple|pahto|gu\\b", name, re.I) and seed % 5 < (3 if r < 4 else 2)
        coat = dict(walls=("#e9e3d5", "#e2dbcb") if white else ("#96644a", "#8a5a42", "#a06f53"), posts="#5c4030", stone="#e4dccb" if white else "#a3795e", roof=("#c8973a", "#c08f34"), skin="stucco" if white else "brick")
        hall = {**coat, "bagan": "bell" if bell else "bud", "great": r > 9, "height": h, "gilt": white, "middle": (circle.coords[0][0], circle.coords[0][1], r)}
        raw[i] = ({**{k: v for k, v in p.items() if k not in ("parts", "num_floors", "roof_shape", "roof_height")}, "class": "temple", "eastern": hall, "height": h}, poly, *rest)
        found += 1
    if found:
        w.note("temples of Bagan", "estimated", "Overture buildings", f"{found} outlines; most have no height on the map, so it follows from their width as it does in the temples that were measured")
    return found


def _ring(c, d, r: float, fine: bool) -> list:
    """The tower's plan: a square whose corners go back in twice."""
    n = o.out(d)
    q = [(1, .42), (.90, .42), (.90, .66), (.78, .66), (.78, .78), (.66, .78), (.66, .90), (.42, .90)] if fine else [(1, .5), (.8, .5), (.8, .8), (.5, .8)]
    q = q + [(-b, a) for a, b in q] + [(-a, -b) for a, b in q] + [(b, -a) for a, b in q]
    return [(c[0] + r * (a * d[0] + b * n[0]), c[1] + r * (a * d[1] + b * n[1])) for a, b in q]


def _bud(M, c, d, r: float, y0: float, y1: float, kind, fine: bool, body: float = .72) -> None:
    """The tower: rows of mouldings that draw in, a ringed cone on it, and a gilded umbrella at the tip."""
    body = y0 + (y1 - y0) * body
    t = np.linspace(0, 1, 15 if fine else 6)
    P = np.array(BUD)
    wide = np.interp(t * P[-1, 1], P[:, 1], P[:, 0]) * r
    rings, high = [], []
    for k, (u, a) in enumerate(zip(t, wide)):
        y = y0 + (body - y0) * u
        if fine and 0 < k < len(t) - 1:  # each row has its ledge, which throws a line of shade
            rings += [_ring(c, d, a * 1.05, fine), _ring(c, d, a * 1.05, fine), _ring(c, d, a * .97, fine)]
            high += [y - .05 * (body - y0) / 15, y + .28 * (body - y0) / 15, y + .34 * (body - y0) / 15]
        else:
            rings.append(_ring(c, d, a, fine))
            high.append(y)
    for A, B, ya, yb in zip(rings, rings[1:], high, high[1:]):
        for i in range(len(A)):
            a, b, a1, b1 = A[i - 1], A[i], B[i - 1], B[i]
            o.pane(M, [(a[0], ya, a[1]), (b[0], ya, b[1]), (b1[0], yb, b1[1]), (a1[0], yb, a1[1])], kind, (c[0], (ya + yb) / 2 - (.0 if yb > ya else 1), c[1]))
    M.level(rings[-1], body, kind)
    _tip(M, c, wide[-1] * .92, body - .02, y1, kind, fine)


def _tip(M, c, r: float, y0: float, y1: float, kind, fine: bool) -> None:
    """A cone of rings, a bud of a banana over it, and the umbrella."""
    h, P = y1 - y0, [(r, y0)]
    many = 7 if fine else 3
    for k in range(many):
        a, y = r * (1 - .72 * k / many), y0 + .55 * h * k / many
        P += [(a, y + .30 * h * .55 / many), (a * .86, y + .55 * h / many * .96)]
    P += [(r * .24, y0 + .56 * h), (r * .30, y0 + .66 * h), (r * .12, y0 + .84 * h)]
    o.lathe(M, c, P, 14 if fine else 7, kind, crease=.9)
    o.lathe(M, c, [(r * .10, y0 + .83 * h), (r * .34, y0 + .85 * h), (r * .20, y0 + .90 * h), (r * .06, y0 + .95 * h), (0, y1)], 12 if fine else 6, GILT, crease=.9)


def _boll(M, c, r: float, y0: float, y1: float, kind, fine: bool) -> None:
    """The bell."""
    h = y1 - y0
    o.lathe(M, c, [(r * a, y0 + h * b * 1.18) for a, b in BOLL], o.sides_for(r, fine), kind, crease=.6)
    _tip(M, c, r * .46, y0 + h * .56, y1, kind, fine)


def _flame(M, a, d, u: float, w: float, y0: float, h: float, deep: float, kind) -> None:
    """The pediment over a door, a leaf of flames with its tip up."""
    line = [(-1, 0), (-1.08, .16), (-.86, .22), (-.90, .40), (-.62, .46), (-.60, .62), (-.34, .68), (-.22, .84), (0, 1.18)]
    line = line + [(-x, y) for x, y in line[-2::-1]]
    front = [(*o.at(a, d, u + x * w / 2, deep), y0 + y * h) for x, y in line]
    m = o.out(d)
    mid = (*o.at(a, d, u, deep), y0 + .1 * h)
    for p, q in zip(front, front[1:]):
        o.pane(M, [(mid[0], mid[2], mid[1]), (q[0], q[2], q[1]), (p[0], p[2], p[1])], kind, (mid[0] - m[0], mid[2], mid[1] - m[1]))
        s = (p[0] - m[0] * deep, p[1] - m[1] * deep), (q[0] - m[0] * deep, q[1] - m[1] * deep)
        o.pane(M, [(p[0], p[2], p[1]), (q[0], q[2], q[1]), (s[1][0], q[2], s[1][1]), (s[0][0], p[2], s[0][1])], kind, (mid[0], y0, mid[1]))


def raise_temple(j, M, rng) -> tuple[float, bool, bool]:
    from . import masses as ms, roofs
    hall, near = j.tags["eastern"], j.near
    g, H, (cx, cz, r) = j.ground, float(hall["height"]), hall["middle"]
    c, y0 = (cx, cz), j.ground - .8
    ang, *_ = roofs.principal(shapely.minimum_rotated_rectangle(j.poly))
    d = np.array([math.cos(ang), math.sin(ang)])
    kind, tower = BLANK, GILT if hall["gilt"] else BLANK
    bell, fine = hall["bagan"] == "bell", near and r > 2.2
    P = np.array(ms.corners(j.poly.simplify(max(.05 * r, .15))), float)[:, :2]
    n = len(P)
    two = not bell and r > 11  # the great ones have a second hall over the first
    block = H * (.13 if bell else .24 if two else .33)  # a stupa stands on low terraces, a temple has a hall in it
    o.slab(M, P, y0, g + block, kind)
    if near:
        s = min(r, 9) / 9
        o.moulding(M, P, [(.42 * s, y0), (.42 * s, g + .06 * H), (.18 * s, g + .075 * H), (0, g + .09 * H)], True, kind)
        o.moulding(M, P, [(0, g + block * .80), (.30 * s, g + block * .86), (.34 * s, g + block * .97), (.55 * s, g + block), (.55 * s, g + block + .35 * s), (-.3 * s, g + block + .35 * s)], True, kind)
    sides = []
    for i in range(n):
        a, b = P[i], P[(i + 1) % n]
        l = float(np.hypot(*(b - a)))
        if l > .6 * r and l > 1.8:
            e = (b - a) / l
            sides.append((float(o.out(e)[0]), l, a, e))  # how far it looks east
    if not bell and sides and near:
        first = max(range(len(sides)), key=lambda k: sides[k][0] + .02 * sides[k][1] / r)
        for k, (_, l, a, e) in enumerate(sides):
            if k == first or l > 1.3 * r and (hall["great"] or (j.seed >> k) % 3 == 0):  # a door, and over it the flames
                w, h = float(np.clip(.42 * r, 1.1, 4.2)), float(np.clip(block * .52, 1.7, 6.5))
                deep = .30 * r if k == first else .12 * r
                q = [o.at(a, e, l / 2 - w * .95), o.at(a, e, l / 2 - w * .95, deep), o.at(a, e, l / 2 + w * .95, deep), o.at(a, e, l / 2 + w * .95)]
                o.slab(M, q, y0, g + h * 1.26, kind)
                f = o.at(a, e, 0, deep)
                o.opening(M, f, e, l / 2, w, g + .1, g + h, 2, HOLE, frame=.16 * w ** .6, proud=.14, sill=False, fine=fine)
                _flame(M, f, e, l / 2, w * 1.9, g + h * 1.12, block * .52, .30, kind)
            if two:  # the great ones have flat pillars all along, and two rows of windows between them under flames of their own
                m = max(int(l / 4.2), 1)
                bays = [v for v in range(m) if abs(l * (v + .5) / m - l / 2) > .30 * r]
                for v in range(m + 1):
                    if abs((u := min(max(l * v / m, .5), l - .5)) - l / 2) > .22 * r:
                        o.slab(M, [o.at(a, e, u - .42), o.at(a, e, u - .42, .24), o.at(a, e, u + .42, .24), o.at(a, e, u + .42)], y0, g + block * .80, kind)
                for v in bays:
                    u = l * (v + .5) / m
                    for low, high, wide in ((.20, .38, 1.15), (.54, .67, .9)):
                        o.opening(M, a, e, u, wide, g + block * low, g + block * high, 2, HOLE, frame=.2, proud=.12, sill=True, fine=fine)
                        _flame(M, a, e, u, wide * 2.1, g + block * high + .2, block * .085, .16, kind)
            m = 0 if two else int(l / max(3.2, .55 * r))
            for v in range(m if r > 4 else 0):
                u = l * (v + .5) / m
                if abs(u - l / 2) > .62 * r:
                    o.opening(M, a, e, u, .9 if r < 12 else 1.4, g + block * .30, g + block * .56, 2, HOLE, frame=.2, proud=.1, sill=False, fine=fine)
    # the terraces, with small stupas on their corners
    many = 4 if bell and r > 6 else 2 if two else 3 if r > 3.5 else 2
    y, step = g + block, H * (.07 if bell else .045)
    for k in range(many):
        a = r * (.90 - (.10 if bell else .13) * k)
        q = o.square(c, d, a)
        o.slab(M, q, y - .3, y + step, kind)
        if near:
            o.moulding(M, q, [(0, y + step * .62), (.05 * a, y + step * .72), (.05 * a, y + step), (-.05 * a, y + step)], True, kind)
            for x, z in q:
                x, z = cx + (x - cx) * .93, cz + (z - cz) * .93
                _boll(M, (x, z), .062 * r, y + step, y + step + .30 * r * (1 - .12 * k), kind, False)
        y += step
    a = r * (.90 - (.10 if bell else .13) * (many - 1))
    if bell:
        _boll(M, c, a * .80, y - .05, g + H, tower, near)
    else:
        high = H * (.15 if two else .055)
        q = o.square(c, d, a * .70)  # the block the tower stands on, with a porch on each of its sides
        o.slab(M, q, y - .3, y + high, kind)
        if near:
            if two:
                o.moulding(M, q, [(0, y + high * .8), (.3, y + high * .86), (.5, y + high), (-.3, y + high)], True, kind)
            for k in range(4):
                p, e = np.array(q[k]), np.array(q[(k + 1) % 4]) - np.array(q[k])
                l = float(np.hypot(*e))
                if two:
                    f = o.at(p, e / l, 0, .1 * r)
                    o.slab(M, [o.at(p, e / l, l * .32), o.at(p, e / l, l * .32, .1 * r), o.at(p, e / l, l * .68, .1 * r), o.at(p, e / l, l * .68)], y - .3, y + high * .78, kind)
                    o.opening(M, f, e / l, l / 2, l * .17, y + .1, y + high * .62, 2, HOLE, frame=.3, proud=.14, sill=False)
                _flame(M, f if two else p, e / l, l / 2, l * (.36 if two else .42), y + (high * .7 if two else H * .02), H * .085, .3 if two else .05 * r, kind)
        y += high
        if two:
            for k in range(2):
                q = o.square(c, d, a * (.60 - .12 * k))
                o.slab(M, q, y - .3, y + .03 * H, kind)
                for x, z in q if near else ():
                    _boll(M, (cx + (x - cx) * .92, cz + (z - cz) * .92), .05 * r, y + .03 * H, y + .03 * H + .2 * r, kind, False)
                y += .03 * H
        if two:  # (Ananda's gilded tower is a sixth as wide as its body, and more than half of it is needle)
            _bud(M, c, d, a * .30, y - .05, g + H, tower, near, .52)
        else:
            _bud(M, c, d, a * .52, y - .05, g + H, tower, near)
    return g + H, False, True

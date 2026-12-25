"""Palaces and forts of India: a sheer wall of the hill's own stone, nearly blind below; on top of it rows of cusped windows, balconies that hang out from the wall
under little domes (`jharokha`), a sloping stone eave along the whole front, and domed kiosks on posts at the corners of the roof."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import buildings as B
from . import masses as ms
from . import ornament as o
from . import roofs
from .ornament import BLANK, GILT, HOLE, LEVEL, TRIM

NAME = re.compile(r"\bmahal\b|\bpalace\b|\bqila\b|\bquila\b|\bkila\b|\bgarh\b|\bkothi\b|महल|\bfort\b", re.I)
FORT = re.compile(r"\bfort\b|\bqila\b|\bquila\b|\bkila\b|\bgarh\b", re.I)
LATE = re.compile(r"hotel|cinema|theatre|theater|hall\b|marriage|banquet|museum shop|raj bhavan|victoria|marble|aga khan|st\.? george|william|bangalore|cubbon|lawns?\b|garden|resort|\bspa\b|emporium|saree|sarees|silver|\boyo\b|budget|guest|\bnear\b|paying|readymade|treebo|\brooms?\b|caf[eé]|jewel|textile|restaurant|sweets|plaza|tower|apartment|society|residency|enclave", re.I)


def known(p: dict, area: float, cc: str, lat: float, lon: float) -> bool:
    """A palace of a raja or a nawab? (Bengal's were built after London's.)"""
    n = p.get("name") or ""
    if cc not in ("IN", "PK") or area < 220 or not NAME.search(n) or LATE.search(n) or cc == "IN" and lon > 86.5 and lat < 26:
        return False
    return p.get("class") in (None, "palace", "castle", "fort", "museum", "civic", "public", "government", "historic", "monument", "house", "residential") and not any(q.get("roof_shape") == "dome" for q, _ in p.get("parts") or [])


def halls(w):
    """The spots the map calls a palace or a fort, where its outline has no name (Udaipur's City Palace is five of them on one blank shape of nine thousand square metres)."""
    if (w.place.get("cc") or "") not in ("IN", "PK"):
        return None
    P = [f.geom for f in w.data["near"].get("place") or [] if f.geom.geom_type == "Point" and NAME.search(f.name or "") and not LATE.search(f.name) and not re.search(r"\bgarh\b|\bkothi\b", f.name, re.I)]
    return shapely.STRtree(P) if P else None


STONE = (((26.924, 75.823), 6, ("#c9745a", "#c46c52", "#cf7f66")), ((26.913, 70.913), 30, ("#cfa565", "#c79b5a")), ((24.577, 73.683), 30, ("#f1e2bf", "#ecdcb6")), ((26.298, 73.018), 12, ("#b07a5e", "#a9705a")),
         ((26.985, 75.851), 5, ("#d2ab72", "#cba56e")), ((27.18, 78.02), 30, ("#a9583f", "#a35139")), ((28.656, 77.241), 25, ("#a8513a", "#a24c36")), ((28.02, 73.31), 40, ("#b5654a", "#ad5f46")), ((26.23, 78.17), 20, ("#c4a272", "#bc9a6a")))


PLASTERED = ("#f1e2bf", "#c9745a")  # Udaipur and Jaipur are painted


def stone(lat: float, lon: float) -> tuple:
    for (a, b), km, c in STONE:
        if math.hypot((lat - a) * 111, (lon - b) * 111 * math.cos(math.radians(lat))) < km:
            return c
    return ("#c2a27a", "#b8956c", "#c9ad88", "#bd9b74")


def lighter(c: str, by: float = .22) -> str:
    return "#" + "".join(f"{round(v + (244 - v) * by):02x}" for v in (int(c[k:k + 2], 16) for k in (1, 3, 5)))


def kiosk(M, c, y: float, r: float, fine: bool, sides: int = 8, start: float = 0.0) -> float:
    """A domed roof on posts, r across to its posts; how high its tip is."""
    n = sides if fine else 4
    H = 1.9 * r + .4
    o.lathe(M, c, [(r * 1.12, y), (r * 1.12, y + .22), (r * 1.02, y + .24)], n, TRIM, start=start)
    M.level([tuple(q) for q in o.ngon(c, r * 1.02, n, start)], y + .24, LEVEL)
    for q in o.ngon(c, r * .9, n, start):
        M.box(q, (1, 0), (.055 * r + .04,) * 2, y + .2, y + H * .62, TRIM)
    top = y + H * .6
    o.lathe(M, c, [(r * .8, top - .02), (r * 1.42, top - .16 * r), (r * 1.45, top - .10 * r), (r * .98, top + .16 * r), (r * .98, top + .30 * r)], n, TRIM, start=start, crease=.3)
    s = 14 if fine else 6
    o.lathe(M, c, [(a, b) for a, b in o.onion_profile(r * .80, top + .28 * r, 1.45 * r)], s, BLANK, crease=1.2)
    if fine:
        o.lathe(M, c, [(.10 * r, top + 1.60 * r), (.03 * r, top + 1.72 * r), (.08 * r, top + 1.82 * r), (0, top + 2.15 * r)], 5, GILT)
    return top + 1.95 * r


def balcony(M, a, d, u: float, y: float, r: float, fine: bool) -> None:
    """Half an octagon hung on the wall: a stem that swells out of it, a sill, dark openings between thin posts, a sloping eave and a dome."""
    c = o.at(a, d, u, -.12 * r)
    n, start = 8, math.atan2(d[1], d[0]) + math.pi / 8
    o.lathe(M, c, [(.12 * r, y - 1.25 * r), (.42 * r, y - .8 * r), (.62 * r, y - .55 * r), (1.0 * r, y - .14 * r), (1.08 * r, y - .12 * r), (1.08 * r, y), (1.0 * r, y), (1.0 * r, y + .75)], n, TRIM, start=start, crease=.4)
    o.lathe(M, c, [(.93 * r, y + .75), (.93 * r, y + 2.15)], n, HOLE, start=start)
    for q in o.ngon(c, r * .97, n, start):
        M.box(q, d, (.07, .07), y + .7, y + 2.2, TRIM)
    if fine:  # cusped heads between them
        o.lathe(M, c, [(.97 * r, y + 1.85), (.99 * r, y + 2.2)], n, TRIM, start=start)
    o.lathe(M, c, [(.98 * r, y + 2.18), (1.5 * r, y + 1.98), (1.52 * r, y + 2.06), (1.0 * r, y + 2.42), (.96 * r, y + 2.55)], n, TRIM, start=start, crease=.3)
    o.lathe(M, c, o.onion_profile(r * .78, y + 2.5, 1.15 * r), 12 if fine else 6, BLANK, crease=1.2)


def raise_palace(j, M, look, rng):
    """On the map's outline, courts and all."""
    g, near, fort = j.ground, j.near, bool(FORT.search(j.tags.get("name") or ""))
    A = j.poly.area
    told = j.tags.get("height") or (j.height if j.laser is not None else None) or (j.tags["num_floors"] * 3.8 if j.tags.get("num_floors") else None)
    H = float(told or np.clip(8.5 + .16 * math.sqrt(A), 10, 25) * (.8 if fort else 1))
    y1 = g + H
    rich = 1 if H < 9 else 2 if H < 17 else 3  # storeys of windows, over a wall without any
    st = min(4.0, (H - 2.5) / rich)
    y0 = y1 - st * rich - .5  # where the blind wall ends
    P = ms.corners(j.poly.simplify(.3))
    outward = []
    rings = [(P, True)] + [(q if shapely.LinearRing(q).is_ccw != shapely.LinearRing(P).is_ccw else q[::-1], False) for q in (np.asarray(h.simplify(.3).coords)[:-1, :2] for h in j.poly.interiors)]
    ledge = [(0, y0 - .25), (.10, y0 - .2), (.16, y0 - .02), (0, y0 + .06)]
    eave = [(0, y1 - .62), (.95, y1 - .92), (.97, y1 - .84), (.12, y1 - .36), (0, y1 - .3)]
    for Q, outer in rings:
        for i in range(len(Q)):
            a, b = Q[i], Q[(i + 1) % len(Q)]
            L = math.hypot(*(b - a))
            if L < .05:
                continue
            d = (b - a) / L
            M.upright(a, b, j.base - .4, y1, y1, BLANK)
            if not near or L < 2.2:
                continue
            n = max(int(L / 2.5), 1)
            hung = set()
            if outer and L > 7:
                k = max(1, round(L / 13))
                r = 1.05 if L < 14 else 1.25
                for q in range(k):
                    u = (q + .5) * L / k
                    for s in range(rich - 1, max(rich - 1 - (rng.random() < .5), 0) - 1, -1):
                        yy = y0 + .35 + s * st
                        balcony(M, a, d, u, yy + .1, min(r, st * .30), near)
                        hung.add((s, round(u / L * n - .5)))
            for s in range(rich):
                for q in range(n):
                    u = (q + .5) * L / n
                    if any(t == s and abs(q - v) < 1.2 for t, v in hung):
                        continue
                    if o.afford(M, "palace windows", 1, 260):
                        o.opening(M, a, d, u, .95, y0 + .6 + s * st, y0 + .6 + s * st + min(1.75, st * .56), 3, frame=.16, proud=.09, fine=near)
            if outer and y0 - g > 4:  # slits low down
                for q in range(max(int(L / 7), 1)):
                    if o.afford(M, "palace slits", 1, 60):
                        u = (q + .5) * L / max(int(L / 7), 1)
                        o.opening(M, a, d, u, .45, y0 - 2.6, y0 - 1.6, 3, frame=.1, proud=.05, fine=False)
        if near:
            o.moulding(M, Q, ledge, True)
            for s in range(1, rich):
                o.moulding(M, Q, [(0, y0 + s * st - .1), (.09, y0 + s * st - .06), (.09, y0 + s * st + .06), (0, y0 + s * st + .1)], True)
            o.moulding(M, Q, eave, True)
        if fort:
            o.battlements(M, Q, y1, 1.5, .5, True, BLANK, 1.1 if near else 2.5, near, .1)
        else:
            o.moulding(M, Q, [(0, y1 - .1), (0, y1 + .85), (.07, y1 + .87), (.07, y1 + 1.0), (-.35, y1 + 1.0), (-.35, y1 - .05)], True, BLANK)
    for t in roofs.triangles(j.poly):
        B._slope(M, t, (0, 0, y1))
    # towers where the wall turns outward, and kiosks on them and over the middle of the long sides
    r = float(np.clip(.028 * math.sqrt(A) + .9, 1.3, 2.3))
    tip, some, far = y1 + 1, 0, -1e9
    for i in range(len(P)):
        a, b, c = P[i - 1], P[i], P[(i + 1) % len(P)]
        u, v = b - a, c - b
        lu, lv = np.hypot(*u), np.hypot(*v)
        if min(lu, lv) < 4 or abs(u[0] * v[1] - u[1] * v[0]) < .5 * lu * lv or not shapely.contains_xy(j.poly, *(b - u / lu * .6 + v / lv * .6)) or some > 7:
            continue
        some += 1
        q = b - u / lu * (r * 1.25) + v / lv * (r * 1.25)
        if fort or H > 13 and min(lu, lv) > 9:  # a round bastion, up to the roof
            R = r * (1.9 if fort else 1.35)
            q = b - u / lu * R * .35 + v / lv * R * .35
            n = o.sides_for(R, near)
            o.lathe(M, q, [(R * 1.12, j.base - .4), (R * 1.0, y0 - .2), (R * 1.0, y1 + .2), (R * 1.08, y1 + .3), (R * 1.08, y1 + 1.0), (R * .92, y1 + 1.0), (R * .92, y1 + .1)], n, BLANK, crease=.4)
            M.level([tuple(z) for z in o.ngon(q, R * .95, n)], y1 + .12, LEVEL)
        tip = max(tip, kiosk(M, tuple(q), y1 + .1, r, near, 8))
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        L = math.hypot(*(b - a))
        if L > 17 and some < 12 and near:
            d = (b - a) / L
            for e in ((0,) if L < 40 else (-.22, .22)):
                some += 1
                q = o.at(a, d, L * (.5 + e), -1.5 * r)
                if shapely.contains_xy(j.poly, *q):
                    tip = max(tip, kiosk(M, tuple(q), y1 + .1, r * .85, near, 4, math.atan2(d[1], d[0]) + math.pi / 4))
    return tip, False, True

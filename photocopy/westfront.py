"""The ends of a pointed church as masons built them: the wall a metre thick, a door in stepped rings, over it the great window with its
stone tracery (or a rose, where France taught), narrower lights beside it, string courses, a coping up the gable and a flower on top.
churches.py calls `end` for the front and for every gable; what it is made of comes from gothic.py, where the great cathedrals are."""

from __future__ import annotations

import math
from types import SimpleNamespace

import numpy as np
import shapely

from . import gothic
from . import ornament as o
from . import masses as ms
from .buildings import BLANK, GLASS, TIMBER, TRIM


def fits(look, s, near) -> bool:
    """Whether a wall end is worth it: pointed, broad and high."""
    return near and look.arch == 3 and s.L > 6 and s.eave - s.low > 4.5 and s.peak - s.eave > .8


def choose(j, A, E, front) -> tuple | None:
    """Which wall has the great door, when somebody drew the church in parts: broad, high, near the middle and at the very front; (mass, side).
    None where a tower stands there, which has the door itself."""
    P = ms.corners(j.poly)
    c, across = np.array([j.poly.centroid.x, j.poly.centroid.y]), np.array([-front[1], front[0]])
    v, u = P @ across, P @ front
    mid, wide, far = (v.min() + v.max()) / 2, max(v.max() - v.min(), 1), u.max()
    if nave := next((m.tags["nave"] for m in A if m.tags.get("nave")), None):  # (a cloister beside it is no part of the front)
        mid, wide = float(np.array(nave) @ across), min(wide, 60)
    best = (0.0, None)
    for m in A:
        q = np.array([m.poly.centroid.x, m.poly.centroid.y])
        if m.role == "tower" and m.poly.area > 14 and m.foot < j.ground + 2 and abs(q @ across - mid) < .16 * wide and q @ front + math.sqrt(m.poly.area) > far - 4 and any(s.low < j.ground + 2.5 and s.L > 3 and np.dot(o.out(s.d), front) > .8 for s in ms.sides(j, A, m, E)):
            return None  # (not where it stands on a broader foot, which is the front)
        if m.role not in ("nave", "body", "porch", "aisle", "transept", "chancel"):
            continue
        for s in ms.sides(j, A, m, E):
            n = o.out(s.d)
            if s.party or n[0] * front[0] + n[1] * front[1] < .9 or s.L < 3.8 or s.eave - j.ground < 5 or m.foot > j.ground + 2.5:
                continue
            if s.low > j.ground + 2.5 and any(q is not m and q.role not in ("column", "pole") and q.peak > j.ground + 2.5 and q.poly.contains(shapely.Point(*o.at(s.a, s.d, s.L * t, .4))) for q in A for t in (.25, .5, .75)):
                continue  # (turrets on its corners do not matter)
            q = np.asarray(o.at(s.a, s.d, s.L / 2))
            score = s.L * min(s.peak - j.ground, 30) * math.exp(-((q @ across - mid) / (.22 * wide)) ** 2) * math.exp(-max(far - q @ front, 0) / 9)
            best = max(best, (score, (id(m), s.i)), key=lambda t: t[0])
    return best[1]


def _door(W, x, w, y1, deep):
    """Rings of stone that step back to two leaves of oak."""
    n = 4 if w > 2.4 else 3
    G = [gothic.lancet(x, w * (1 - .13 * i), -.5, y1 - w * .075 * i, 9) for i in range(n + 1)]
    for i in range(n):
        z = -deep * (i + .3) / n
        W.plate(G[i].difference(G[i + 1]), z, z - deep / n, TRIM if i % 2 == 0 else BLANK)
    W.flat(G[-1], -deep, TIMBER)
    W.box(x - .04, x + .04, -.5, G[-1].bounds[3] - .15, -deep, -deep + .06, TRIM)
    W.plate(gothic.rib(G[0], .28).intersection(shapely.box(x - w, y1 - w * 1.1, x + w, y1 + 2)), .22, 0, TRIM)
    for i, y in enumerate((-.18, -.34)):
        W.box(x - w * .62 - .3 * i, x + w * .62 + .3 * i, y - .5, y + .16, -deep, .3 + .34 * i, TRIM)


def end(j, M, A, m, s, look, door: bool, upto: float | None = None) -> None:
    """One gable end of the church `m`; `door`: the one that people go in by. `upto`: only so high, the foot of a tower."""
    L, T = s.L, float(np.clip(s.L * .07, .7, 1.2))
    g = max(s.low, j.ground) if door else s.low
    a = np.asarray(o.at(s.a, s.d, 0, T))
    W = gothic.Wall(M, SimpleNamespace(w=lambda u, v: (u, v), y=g, e=np.array([1.0, 0.0])), a, a + np.asarray(s.d) * L)
    roof = s.peak if upto is None else g + upto
    H, G, c, foot = min(s.eave, roof) - g, max(roof - s.eave, 0.0), L / 2, min(j.base - .4, g - .3) - g if g < j.ground + 1 else 0.0
    xs = np.linspace(0, L, 49)
    line = shapely.LineString([(x, min(float(m.top(*o.at(s.a, s.d, x, -.05))), roof) - g) for x in xs]).simplify(.08)  # the top of the wall as the roof leaves it
    top_ = np.asarray(line.coords)
    slope = lambda x: float(np.interp(x, top_[:, 0], top_[:, 1]))
    others = [q for q in A if q is not m and q.role not in ("pole",)]

    def free(x, w, y0) -> bool:
        """Nothing stands before that stretch of the wall."""
        return not any(max(q.peak, q.eave) > g + y0 + .4 and any(q.poly.contains(shapely.Point(*W.P(x + k * w, 0, .5)[::2])) for k in (-.5, 0, .5)) for q in others)

    holes, y = [], H * .10
    if door and free(c, 1.6, 0):
        slim = H > 1.5 * L  # between two towers, or the foot of one: everything narrow and tall
        w = float(np.clip(L * (.38 if slim else .25), 1.7, 5.2))
        y = min(w * (1.8 if slim else 1.55), H * .46)
        holes.append(("door", c, w, y))
        if L > 17 and H > 9:
            holes += [("door", x, w * .62, y * .68) for x in (L * .17, L * .83) if free(x, w * .62, 0)]
    sill = y + max(H * .07, .9) if door else H * .22
    w, most = float(np.clip(L * (.44 if L < 16 else .36), 1.8, 9.0)), 3.7 if H > 1.5 * L else 2.5
    room = lambda w: slope(c + w / 2) - .5 - sill
    if free(c, w, sill):
        while w > 1.6 and room(w) < w * 1.45:
            w *= .92
        if look.rose and door and 4.5 < room(w) < 2.2 * w and L > 12:
            r = min(room(w) * .40, L * .20, 6.0)
            yy = min(H + G * .22, sill + room(w) * .5)
            holes.append(("rose", c, r, max(yy, sill + r)))
        elif room(w) > 2.2:
            holes.append(("window", c, w, sill, sill + min(room(w) * .97, w * most)))
    big = next((q for q in holes if q[0] != "door"), None)
    if L > 13:  # on either side, before the aisles
        for x in (L * .16, L * .84):
            k = min(L * .11, 2.6)
            y0 = max([q[3] + .7 for q in holes if q[0] == "door" and abs(q[1] - x) < q[2]] + [sill * .8])
            y1 = min(slope(x + (k / 2 if x > c else -k / 2)) - .7, y0 + k * 3.4)
            if y1 - y0 > k * 1.5 and free(x, k, y0) and (big is None or abs(x - c) > k / 2 + big[2] * (1 if big[0] == "rose" else .5) + .5):
                holes.append(("window", x, k, y0, y1))
    if big:
        top = big[3] + big[2] if big[0] == "rose" else big[4]
        k = min((roof - g - top) * .20, .9)
        if k > .3 and min(slope(c - k * 1.4), slope(c + k * 1.4)) > top + (roof - g - top) * .44 + k * 1.3:
            holes.append(("eye", c, k, top + (roof - g - top) * .44))

    wall = shapely.Polygon([(0, foot), (L, foot), *top_[::-1]])
    cut = {"door": lambda q: gothic.lancet(q[1], q[2], foot - .1, q[3], 9), "window": lambda q: gothic.lancet(q[1], q[2], q[3], q[4]), "rose": lambda q: shapely.Point(q[1], q[3]).buffer(q[2], quad_segs=12), "eye": lambda q: gothic.foils(q[1], q[3], q[2], 4, math.pi / 4, 3)}
    W.plate(wall.difference(shapely.union_all([cut[q[0]](q) for q in holes])) if holes else wall, 0, -T + .02, BLANK)
    for q in holes:
        if q[0] == "door":
            _door(W, *q[1:], T - .06)
        elif q[0] == "rose":
            gothic.rose(W, q[1], q[3], q[2], deep=T - .06, petals=12 if q[2] > 2 else 8)
        elif q[0] == "eye":
            W.flat(cut["eye"](q).buffer(.05), -T + .1, GLASS)
        else:
            gothic.window(W, q[1], q[2], q[3], q[4], 1 if q[2] < 1.3 else 2 if q[2] < 3 else 4 if q[2] < 6.5 else 6, T - .06)
    for y in {round(sill - .45, 2), round(H, 2)} if door else {round(sill - .45, 2)}:  # string courses, stopped by whatever they meet
        x = 0.0
        for q in sorted((q for q in holes if q[0] != "eye"), key=lambda q: q[1]):
            half = q[2] if q[0] == "rose" else q[2] / 2
            y0, y1 = (foot, q[3]) if q[0] == "door" else (q[3] - q[2], q[3] + q[2]) if q[0] == "rose" else (q[3], q[4])
            if y0 - .6 < y < y1 + .4:
                if q[1] - half - .35 > x + 1.2:
                    W.ledge(y, .3, .24, x, q[1] - half - .35)
                x = q[1] + half + .35
        if L > x + 1.2:
            W.ledge(y, .3, .24, x, L)
    if foot < 0 or g < j.ground + 1:  # the plinth
        x = 0.0
        for q in sorted((q for q in holes if q[0] == "door"), key=lambda q: q[1]):
            W.box(x, q[1] - q[2] * .8, foot, .75, 0, .16, BLANK, top=.1)
            x = q[1] + q[2] * .8
        W.box(x, L, foot, .75, 0, .16, BLANK, top=.1)
    rise = math.hypot(c, G)
    cope = .42 * rise / c
    up = [(x, y + cope) for x, y in top_]
    W.plate(shapely.Polygon([(-.15, top_[0, 1] - .1), *[(x, y - .1) for x, y in top_], (L + .15, top_[-1, 1] - .1), (L + .15, up[-1][1]), *up[::-1], (-.15, up[0][1])]), .16, -T - .25, TRIM)
    if look.pins and L > 9:
        n = int(rise / 1.7)
        for i in range(1, n):
            for sd in (-1, 1):
                x = c + sd * c * (1 - i / n)
                gothic.leaf(M, W.P(x, 0, -.2)[::2], g + slope(x) + cope - .1, .55, W.d * sd)
    if look.buttress and H > 4 and g < j.ground + 1:
        w = float(np.clip(H * .08, .5, 1.5))
        at = [w / 2, L - w / 2]
        if L > 12 and big:
            k = (big[2] if big[0] == "rose" else big[2] / 2) + w * .5 + .5
            dw = max([q[2] * .7 + w / 2 for q in holes if q[0] == "door" and q[1] == c] + [0])
            at += [c - max(k, dw), c + max(k, dw)]
        for i, x in enumerate(at):
            if all(abs(x - q[1]) > w / 2 + (q[2] if q[0] == "rose" else q[2] / 2) for q in holes if q[0] != "eye") and free(x, w, 0):
                p = W.P(0, 0, 0)
                o.buttress(M, (p[0], p[2]), s.d, x, w, w * (1.4 if i < 2 else 1.0), j.base - .4, g + (H if i < 2 else slope(x) - 1.2), pin=max(H * .25, 2.0) if look.pins and i < 2 else 0)


def clear(j, A, m, s) -> float:
    """How high a wall is hidden where it is freest, a quarter of its way at least. (`low` is the highest thing that stands before any of it: one transept across the aisles of Leiden's
    Pieterskerk had left fifty metres of them without a window.)"""
    n = o.out(s.d)
    P = [(s.a[0] + s.d[0] * s.L * t + n[0] * .35, s.a[1] + s.d[1] * s.L * t + n[1] * .35) for t in np.linspace(.03, .97, 25)]
    own = max(m.foot, j.ground)
    high = [max((float(q.top(*p)) for q in A if q is not m and q.role not in ("column", "pole") and q.foot < own + 1.5 and shapely.contains_xy(q.poly, *p)), default=own) for p in P]
    return max(float(np.quantile(high, .25)), own)


def side(j, M, A, m, s, look) -> int:
    """A long wall of a pointed church with buttresses: to every bay one broad window with stone tracery, all with one sill and one head, in a wall that is
    half a metre thick. How many bays it has, 0 where there is no room for that."""
    L, T, H = s.L, .5, s.eave - s.low
    if L < 2.4 or H < 5 or m.role not in ("nave", "body", "aisle", "transept", "chancel", "apse"):
        return 0
    n = max(1, round(L / float(np.clip(H * .48, 4.2, 7.5))))
    b, g = L / n, s.low
    low = g < j.ground + 2.5
    w = min(b * (.60 if b > 3.4 else .66), H * .42, 4.6)
    y0, y1 = H * (.26 if low else .14), H * (.90 if low else .88)
    y0 = max(y0, y1 - w * 4.6)
    if w < 1.3 or y1 - y0 < w * 1.3:
        return 0
    a = np.asarray(o.at(s.a, s.d, 0, T))
    W = gothic.Wall(M, SimpleNamespace(w=lambda u, v: (u, v), y=g, e=np.array([1.0, 0.0])), a, a + np.asarray(s.d) * L)
    others = [q for q in A if q is not m and q.role not in ("pole",)]
    free = lambda x: not any(max(q.peak, q.eave) > g + y0 + .4 and any(q.poly.contains(shapely.Point(*W.P(x + k * w, 0, .4)[::2])) for k in (-.5, 0, .5)) for q in others)
    at = [x for x in (np.arange(n) + .5) * b if free(x)]
    if not at:
        return 0
    foot = min(j.base - .4, g - .3) - g if low else 0.0
    W.plate(shapely.box(0, foot, L, H).difference(shapely.union_all([gothic.lancet(x, w, y0, y1) for x in at])), 0, -T + .02, BLANK)
    for x in at:
        gothic.window(W, x, w, y0, y1, 2 if w < 2.7 else 3 if w < 3.6 else 4, T - .05)
    W.ledge(y0 - .35, .22, .22, 0, L)
    W.ledge(H, .22, .3, 0, L)
    return n


def plain(j, M, A, m, s, look, door: bool) -> None:
    """The front of a round-arched or classical church that somebody drew in parts."""
    from . import churches
    churches.facade(j, M, A, m, s, look, np.random.default_rng(j.tags.get("seed") or 1), [t for t in A if t.role == "tower"])

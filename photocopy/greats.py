"""Great bridges: long suspension bridges with their towers, stiffening trusses, cables and anchorages, and Tower Bridge.

bridges.FAMOUS says what a bridge measures and in which style its towers are; one the map only calls a long suspension bridge gets
the same parts in the sizes such a span needs. Heights in here are over the deck, `a` runs along the bridge and `v` across it.
"""

from __future__ import annotations

import functools
import math
from contextlib import contextmanager

import numpy as np
import shapely
import shapely.affinity
from scipy.interpolate import PchipInterpolator

from . import kit as K
from . import ornament as o
from .buildings import ACCENT, BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM
from .buildings import triangles

SOCKET = 23  # the collars and sockets on a great cable


@contextmanager
def wearing(M, **kinds):
    """For a while a kind of surface is something else: wearing(M, BLANK=(K.STONE, "#ccc", .4))."""
    names = dict(ACCENT=ACCENT, BLANK=BLANK, GILT=GILT, GLASS=GLASS, IRON=IRON, LEVEL=LEVEL, PITCHED=PITCHED, SHEET=SHEET, TIMBER=TIMBER, TRIM=TRIM)
    if not hasattr(M, "wear"):  # (a church of the town, not a kit of its own: it has the stuffs of its family)
        yield
        return
    was, M.wear = M.wear, M.wear | {names[k]: v for k, v in kinds.items()}
    try:
        yield
    finally:
        M.wear = was


class Place:
    """A spot on a bridge with its own axes: along, across, up from the deck."""

    def __init__(self, b, s: float, v: float = 0.0, y: float | None = None):
        d = b.at(min(s + .5, b.length)) - b.at(max(s - .5, 0))
        self.d = d / max(np.hypot(*d), 1e-6)
        self.n = np.array([-self.d[1], self.d[0]])
        self.c = b.at(s) + self.n * v
        self.y = float(b.deck(s)) if y is None else y

    def __call__(self, a, v, h):
        p = self.c + self.d * a + self.n * v
        return np.array([float(p[0]), self.y + float(h), float(p[1])])

    def aside(self, a, v):
        q = Place.__new__(Place)
        q.d, q.n, q.c, q.y = self.d, self.n, self.c + self.d * a + self.n * v, self.y
        return q

    @property
    def spot(self):
        return float(self.c[0]), float(self.c[1])


def quad(M, pts, n, kind):
    """A flat face through these corners that looks the way n points, more or less."""
    p = [(float(x), float(y), float(z)) for x, y, z in pts]  # (plain numbers: a cathedral has a hundred thousand of these)
    (x0, y0, z0), a, b, c = p[0], 0.0, 0.0, 0.0
    for (x1, y1, z1), (x2, y2, z2) in zip(p[1:-1], p[2:]):
        u0, u1, u2, v0, v1, v2 = x1 - x0, y1 - y0, z1 - z0, x2 - x0, y2 - y0, z2 - z0
        a, b, c = a + u1 * v2 - u2 * v1, b + u2 * v0 - u0 * v2, c + u0 * v1 - u1 * v0
    l = math.sqrt(a * a + b * b + c * c)
    if l < 1e-7:
        return
    if a * float(n[0]) + b * float(n[1]) + c * float(n[2]) < 0:
        p, l = p[::-1], -l
    M.face(p, (a / l, b / l, c / l), kind)


def loft(M, at: Place, A, ya, B, yb, kind, top=None, foot=None):
    """Walls between two outlines in the plan, (along, across) corner for corner, at two heights; `top` and `foot` close it.
    `kind` is one for all, or a rule that says by a side's breadth."""
    A, B = np.asarray(A, float), np.asarray(B, float)
    turn = np.sign(sum(A[i][0] * A[(i + 1) % len(A)][1] - A[(i + 1) % len(A)][0] * A[i][1] for i in range(len(A)))) or 1
    for i in range(len(A)):
        j = (i + 1) % len(A)
        e = A[j] - A[i] if np.hypot(*(A[j] - A[i])) > 1e-6 else B[j] - B[i]
        out = np.array([e[1], -e[0]]) * turn
        w = at.d * out[0] + at.n * out[1]
        quad(M, [at(*A[i], ya), at(*A[j], ya), at(*B[j], yb), at(*B[i], yb)], (w[0], 0, w[1]), kind(float(np.hypot(*(A[j] - A[i])))) if callable(kind) else kind)
    for poly, y, up, k in ((B, yb, 1, top), (A, ya, -1, foot)):
        if k is not None:
            for t in triangles(shapely.Polygon(poly)):
                quad(M, [at(*q, y) for q in t], (0, up, 0), k)


def block(M, at: Place, a0, a1, v0, v1, y0, y1, kind, top=True, foot=False, shrink=0.0):
    A = [(a0, v0), (a1, v0), (a1, v1), (a0, v1)]
    B = [(a0 + shrink, v0 + shrink), (a1 - shrink, v0 + shrink), (a1 - shrink, v1 - shrink), (a0 + shrink, v1 - shrink)]
    loft(M, at, A, y0, B, y1, kind, kind if top else None, kind if foot else None)


def notched(a, v, na, nv):
    """A rectangle, half sizes a and v, whose corners step in twice."""
    q = [(a, v - 2 * nv), (a - na, v - 2 * nv), (a - na, v - nv), (a - 2 * na, v - nv), (a - 2 * na, v)]
    q = q + [(-x, z) for x, z in q[::-1]]
    return q + [(-x, -z) for x, z in q]


def ledge(M, at, A, y0, y1, out, kind=TRIM):
    """A moulding round an outline: out by a little, then by all, then a slope back for the rain."""
    P = shapely.Polygon(A)
    grow = lambda by: np.asarray(shapely.geometry.polygon.orient(P.buffer(by, join_style="mitre", mitre_limit=3), 1.0).exterior.coords)[:-1]
    h = y1 - y0
    a, b, c = grow(0.0), grow(out * .45), grow(out)
    if len({len(a), len(b), len(c)}) > 1:
        return
    # the rings start at the same corner
    b, c = (np.roll(q, -int(np.argmin(((q - a[0]) ** 2).sum(1))), 0) for q in (b, c))
    loft(M, at, a, y0, b, y0 + h * .3, kind)
    loft(M, at, b, y0 + h * .3, c, y0 + h * .45, kind)
    loft(M, at, c, y0 + h * .45, c, y0 + h * .85, kind)
    loft(M, at, c, y0 + h * .85, a, y1, kind)


# ------------------------------------------------------------------------------------------------ steel towers

def deco_tower(M, b, s, high, plane, bed, water, more):
    """The Golden Gate's: two legs whose corners and faces fold back in steps, slimmer over every strut, struts faced with eleven folds, and X braces
    below the road. How many steps and folds, and how wide: counted and measured on photographs taken from its footway."""
    at = Place(b, s)
    y0 = at.y
    # struts, as shares of the height over the road: measured off photographs taken square on
    struts = [(.213, .315), (.478, .573), (.705, .787), (.915, .992)]
    foot = max(bed, water + 13.0) - y0 if water > -1e3 else bed - y0
    big = high / 152
    deep = (more.get("truss") or (-8, 0))[0]
    size = [(8.2, 5.0), (7.15, 4.25), (6.35, 3.9), (5.6, 3.55), (4.9, 3.2)]  # half sizes of a leg, along and across, from the foot up
    size = [(a * big, v * big) for a, v in size]
    folded = lambda a, v, out=0.0: notched(a + out, v + out, a * .12, v * .17)
    ribs = ((.46, .34), (.20, .52))  # and up each face a broad rib with a narrow one on it: share of its width, and how far out
    stops = [foot, deep - 2.5, *(q[1] * high for q in struts)]
    for side in (1, -1):
        leg = at.aside(0, side * plane)
        for i, (a, v) in enumerate(size):
            y, z = stops[i], stops[i + 1]
            A = folded(a, v)
            loft(M, leg, A, y, A, z - .75 * big, ACCENT)
            # it stops at a ledge, and the next stands back on it
            P = folded(a, v, .3)
            loft(M, leg, P, z - .75 * big, P, z - .35 * big, ACCENT, top=ACCENT, foot=ACCENT)
            loft(M, leg, A, z - .35 * big, A, z, ACCENT, top=ACCENT)
            if i < 4:
                for (p0, q0), (p1, q1) in zip(P, P[1:] + P[:1]):  # with a rail for whoever paints it
                    M.bar(leg(p0, q0, z + .7), leg(p1, q1, z + .7), .06, sort=K.BAR)
            for e in (1, -1):
                for wide, out in ribs:
                    out *= big
                    block(M, leg, *sorted((a * e, (a + out) * e)), -v * wide, v * wide, y, z - 1.2 * big, ACCENT)
                    block(M, leg, -a * wide, a * wide, *sorted((v * e, (v + out * .8) * e)), y, z - 1.2 * big, ACCENT)
        # where it comes up through the footway: a collar of plate riveted round it, on a bead of tar
        a, v = size[1]
        whole = shapely.union_all([shapely.Polygon(folded(a, v)), *(q for wide, o_ in ribs for out in (o_ * big,) for q in (shapely.box(-a - out, -v * wide, a + out, v * wide), shapely.box(-a * wide, -v - out * .8, a * wide, v + out * .8)))])
        round_ = lambda out: np.asarray(shapely.geometry.polygon.orient(whole.buffer(out, join_style="mitre"), 1.0).exterior.coords)[:-1]
        loft(M, leg, round_(.045), .1, round_(.045), .40, ACCENT, top=ACCENT)
        with wearing(M, ACCENT=(K.METAL, "#2b2826", 0)):
            loft(M, leg, round_(.085), .1, round_(.055), .19, ACCENT, top=ACCENT)
        if foot + 9 < stops[1]:  # it stands on a broad shoe
            a, v = size[0]
            shoe = lambda out: folded(a, v, out)
            loft(M, leg, shoe(1.15), foot, shoe(1.15), foot + 2.4, ACCENT)
            loft(M, leg, shoe(1.15), foot + 2.4, shoe(.45), foot + 4.6, ACCENT)
            loft(M, leg, shoe(.45), foot + 4.6, shoe(.45), foot + 6.2, ACCENT, top=ACCENT)
        a, v = size[4]
        block(M, leg, -a * .8, a * .8, -v * .55, v * .55, high, high + 2.3, ACCENT, shrink=.3)
        block(M, leg, -a * .42, a * .42, -v * .34, v * .34, high + 2.3, high + 3.6, ACCENT, shrink=.2)
        M.bar(leg(0, 0, high + 3.6), leg(0, 0, high + 7.2), .28, sort=K.ROD)
        M.bar(leg(0, 0, high + 6.2), leg(0, 0, high + 6.9), .9, sort=K.ROD)
    for i, (lo, hi) in enumerate(struts):
        y, z = lo * high, hi * high
        v = plane - size[i + 1][1] + .3  # the leg below it is the broader
        D = size[i + 1][0] * .60
        h = z - y
        # eleven folds, some one and a half metres from ridge to ridge and of which ten points show between the legs, each cut off slantwise at its foot so that they end in a row of points
        k = 11
        fold = lambda deep: [(D + (deep * big if j % 2 else 0), -v + 2 * v * j / (2 * k)) for j in range(2 * k + 1)]
        both = lambda q: q + [(-p, o) for p, o in q[::-1]]
        loft(M, at, both(fold(.40)), y + h * .36, both(fold(.40)), z - h * .10, ACCENT)
        loft(M, at, both(fold(.02)), y + h * .36 - 1.15 * big, both(fold(.40)), y + h * .36, ACCENT)  # each fold runs out in a point
        block(M, at, -D - .02 * big, D + .02 * big, -v, v, y + h * .22, y + h * .36 - 1.15 * big + .02, ACCENT, foot=True)
        block(M, at, -D - .55 * big, D + .55 * big, -v, v, z - h * .10, z, ACCENT, foot=True)
        block(M, at, -D * .86, D * .86, -v, v, y + h * .06, y + h * .22 + .02, ACCENT, foot=True)
        block(M, at, -D * .74, D * .74, -v, v, y, y + h * .06, ACCENT, foot=True)
        # Brackets step the opening's corners in, by few and uneven steps that run far down the leg: how far in and how far down, off two photographs
        # of the opening over the road. Those of the openings above it are shorter. Each is two layers, the outer a little smaller
        run = min(((y - (struts[i - 1][1] * high if i else 0)) / (struts[0][0] * high)) ** 1.5, 1) * big
        for e in (1, -1):
            for q, (w, d) in enumerate(((3.5, .9), (2.8, 2.4), (2.05, 4.9), (1.4, 9.2), (.8, 15.5))):
                for less, out in ((0, .76), (.26, .90)):
                    block(M, at, -D * out + .02 * q, D * out - .02 * q, *sorted((e * v, e * (v - .3 - (w - less) * big))), y - d * run + less * big, y + .05 + h * .06 * (out > .8), ACCENT, top=False, foot=True)
            if i:  # and at the foot of the opening over the strut below
                y2 = struts[i - 1][1] * high
                for q, (w, d) in enumerate(((3.25, 1.05), (2.55, 1.9), (1.75, 3.2), (.95, 5.1)), 1):
                    block(M, at, -D * (1.06 - .03 * q), D * (1.06 - .03 * q), *sorted((e * v, e * (v - w * .82 * big))), y2 - .05, y2 + d * .95 * big, ACCENT, top=True)
    if more.get("lamps"):  # a beacon for aircraft over the topmost strut
        y = struts[-1][1] * high
        M.bar(at(0, 0, y), at(0, 0, y + 3.2), .5, .5, K.LACED)
        with wearing(M, ACCENT=(K.METAL, "#b9b6ad", 0)):
            M.bar(at(0, 0, y + 3.2), at(0, 0, y + 4.5), .8, sort=K.ROD)
    # below the road: a strut under the trusses, two crossings of braces, a strut between them
    top = deep - 1.0
    v = plane - size[0][1]
    if top - foot > 18:
        mid = (top + foot) / 2
        for y, h in ((top - 3.4, 3.4), (mid - 1.6, 3.2), (foot, 3.0)):
            block(M, at, -3.4 * big, 3.4 * big, -v - .2, v + .2, y, y + h, ACCENT, foot=True)
        for y, z in ((foot + 3.0, mid - 1.6), (mid + 1.6, top - 3.4)):
            for e in (1, -1):
                for a in (-2.6 * big, 2.6 * big):
                    M.bar(at(a, -e * v, y), at(a, e * v, z), 1.3, 2.3, K.BOX, up=(0, 1, 0))
                M.bar(at(0, -e * v, y), at(0, e * v, z), 4.2, 1.4, K.LACED)
            c = (y + z) / 2
            block(M, at, -3.35 * big, 3.35 * big, -2.0, 2.0, c - 2.0, c + 2.0, ACCENT, foot=True)
    if more.get("lamps"):  # those on foot go round the outside of the legs, on a shelf held by brackets
        a, v = size[1][0] + 4.0, plane + size[1][1] + 3.75
        for e in (1, -1):
            near = plane - 1.4
            shelf = [(a, near), (a, plane + 1.4), (a - 1.0, v - 1.9), (a - 2.9, v - .5), (a - 5.0, v), (5.0 - a, v), (2.9 - a, v - .5), (1.0 - a, v - 1.9), (-a, plane + 1.4), (-a, near)]
            shelf = [(p, e * q) for p, q in shelf]
            with wearing(M, LEVEL=(K.CONCRETE, "#8f8b84", 0)):
                loft(M, at, shelf, .02, shelf, .16, LEVEL, top=LEVEL)
            loft(M, at, shelf, -.62, shelf, .02, ACCENT, foot=ACCENT)  # its steel rim
            for (p0, q0), (p1, q1) in zip(shelf, shelf[1:]):
                M.bar(at(p0, q0 * .995, .82), at(p1, q1 * .995, .82), .05, 1.34, K.RAIL, size=.17)
                _handrail(M, at(p0, q0 * .995, 1.56), at(p1, q1 * .995, 1.56))
                M.bar(at(p0, q0, -.6), at(p1, q1, -.6), .32, .14, K.BAR)
            for q in np.linspace(-a + 2.6, a - 2.6, 6):
                M.bar(at(q, e * (plane + size[1][1] - .2), -3.4), at(q, e * (v - .5), -.7), .26, .34, K.ROLLED)
    _pier(M, b, s, at, plane + size[0][1] + 2.2, 8.2 * big + 2.4, foot, bed, water, more)


def _pier(M, b, s, at, v, a, foot, bed, water, more):
    """Concrete steps under a steel tower, and round one that stands out in deep water the ring that keeps ships off."""
    low = bed - at.y
    step = [(1.0, foot), (1.13, foot - (foot - max(low, water - at.y)) * .42), (1.27, foot - (foot - max(low, water - at.y)) * .74)]
    was = foot
    for i, (f, y) in enumerate(step):
        z = step[i + 1][1] if i < 2 else low
        c = [(a * f, v * f - a * .5 * f), (a * f * .55, v * f), (-a * f * .55, v * f), (-a * f, v * f - a * .5 * f)]
        plan = [*c, *((-p, -q) for p, q in c)]
        loft(M, at, plan, z, plan, y, BLANK, top=BLANK)
        was = y
    if not more.get("fender") or water < -1e3:
        return
    on = b.more.get("on")
    if on is None:
        return
    cuts = np.flatnonzero(np.diff(np.r_[False, ~np.asarray(on, bool), False].astype(int))).reshape(-1, 2)
    for i, j in cuts:  # ashore, or nearly; but a map may have the pier itself as land
        if b.s[j - 1] - b.s[i] > 120 and b.s[i] - 200 < s < b.s[j - 1] + 200:
            return
    w = water - at.y
    n = 48
    ring = lambda A, V: [(A * math.copysign(abs(math.cos(t)) ** .82, math.cos(t)), V * math.copysign(abs(math.sin(t)) ** 1.05, math.sin(t))) for t in np.arange(n) / n * 2 * math.pi]
    big, small = ring(24.5, 46), ring(17.5, 39)
    loft(M, at, big, w - 9, big, w + 4.6, BLANK)
    for i in range(n):
        j = (i + 1) % n
        quad(M, [at(*big[i], w + 4.6), at(*big[j], w + 4.6), at(*small[j], w + 4.6), at(*small[i], w + 4.6)], (0, 1, 0), BLANK)
        mid = np.add(small[i], small[j]) / 2
        q = at(0, 0, 0) - at(*mid, 0)
        quad(M, [at(*small[i], w - 6), at(*small[j], w - 6), at(*small[j], w + 4.6), at(*small[i], w + 4.6)], q, BLANK)


def steel_tower(M, b, s, high, plane, bed, water, more):
    """The steel towers most long bridges have: two tapering legs of riveted plate, struts, and braces that cross between them."""
    at = Place(b, s)
    leg = float(np.clip(high / 24, .7, 5.0))
    below = bed - at.y
    foot = max(below, (water - at.y + 5) if water > -1e3 else below)
    lean = .06 * high * .3
    inn = lambda h: plane + max(0.0, (high - h)) / max(high - foot, 1) * lean
    n = max(3, round((high - foot) / (30 if high > 60 else 16)))
    lv = np.linspace(foot, high, n + 1)
    style = more.get("style") or "cross"
    for e in (1, -1):
        for y, z in zip(lv, lv[1:]):
            f, g = (1.25 - .4 * (q - foot) / (high - foot) for q in (y, z))
            A = [(p * f, q * f + e * inn(y)) for p, q in notched(leg * .95, leg * .62, leg * .1, leg * .1)]
            B = [(p * g, q * g + e * inn(z)) for p, q in notched(leg * .95, leg * .62, leg * .1, leg * .1)]
            loft(M, at, A, y, B, z, ACCENT, top=ACCENT if z == lv[-1] else None)
        block(M, at.aside(0, e * plane), -leg, leg, -leg * .6, leg * .6, high, high + leg * .6, ACCENT, shrink=leg * .15)
        o.lathe(M, at.aside(0, e * plane).spot, [(leg * .3, at.y + high + leg * .6), (leg * .36, at.y + high + leg), (.05, at.y + high + leg * 1.9)], 10, ACCENT)
    clear = 5.6
    for i, (y, z) in enumerate(zip(lv, lv[1:])):
        w = leg * .55
        if not -7 < z < clear and i < n:
            for a in (-leg * .7, leg * .7):
                M.bar(at(a, -inn(z), z - leg * .5), at(a, inn(z), z - leg * .5), w * .7, leg * .95, K.BOX)
            M.bar(at(0, -inn(z), z - leg * .5), at(0, inn(z), z - leg * .5), leg * 1.1, leg * .8, K.LACED)
        if style == "cross" and not (y < clear and z > -7):
            for e in (1, -1):
                M.bar(at(0, -e * inn(y), y), at(0, e * inn(z), z - leg * .5), leg * .9, leg * .55, K.LACED)
    _pier(M, b, s, at, plane + lean + leg * 1.4, leg * 1.7, foot, bed, water, more)


def lattice_tower(M, b, s, high, planes, bed, water, more):
    """Manhattan Bridge's: four slim columns under one broad cornice, crossed braces in the outer bays and a tall pointed arch in the middle one,
    above the road and again below it. Heights and counts were taken off a photograph from Washington Street, its scale from the published 102 m."""
    at = Place(b, s)
    P = sorted({e * p for p in planes for e in (1, -1)})
    foot = max(bed - at.y, (water - at.y + 7) if water > -1e3 else bed - at.y)
    f = high / 53
    half = 1.25 * f  # of a column, across
    low = lambda h: float(np.clip((-17 * f - h) / max(-17 * f - foot, 1), 0, 1)) ** 2  # they flare to the foot
    deep, wide = lambda h: (2.2 + 2.6 * low(h)) * f, lambda h: half + 1.0 * f * low(h)
    shelf, frieze, top = 15 * f, 46 * f, high - 1.9 * f
    up, down = np.linspace(shelf + 1.2 * f, frieze, 6), np.linspace(-23 * f, -7.4 * f, 4)
    lv = np.r_[np.linspace(foot + 2.6 * f, -17 * f, 7), -7.4 * f, shelf, frieze, top]
    BOW = np.linspace(0, 1, 9)

    def console(leg, along, side, y, tall, out, thick):
        """A curved bracket with an open web, that spreads from a column's face up to what it carries."""
        way = lambda x, z, h: leg(along * (deep(0) - .1 + x), z, h) if along else leg(z, side * (half - .05 + x), h)
        pts = [(out * (1 - math.sqrt(max(1 - q * q, 0))), y - tall * (1 - q)) for q in BOW]
        for z in (-thick, thick):
            for (x0, h0), (x1, h1) in zip(pts, pts[1:]):
                M.bar(way(x0, z, h0), way(x1, z, h1), .16, .34, K.BOX)
            for (x0, h0), (x1, h1) in zip(pts[2:], pts[4:]):
                M.bar(way(x0, z, h0), way(0, z, h1), .10, .16, K.BAR)
                M.bar(way(0, z, h0), way(x1, z, h1), .10, .16, K.BAR)
        M.bar(way(0, 0, y - .1), way(out, 0, y - .1), 2 * thick + .2, .2, K.BOX)

    for v in P:
        leg = at.aside(0, v)
        for y, z in zip(lv, lv[1:]):
            loft(M, leg, notched(deep(y), wide(y), .25, .22), y, notched(deep(z), wide(z), .25, .22), z, ACCENT)
            for e in (1, -1):
                M.bar(leg(e * (deep(y) + .05), 0, y), leg(e * (deep(z) + .05), 0, z), 1.1 * f, .3, K.LACED, up=(at.d[0], 0, at.d[1]))
        # a splayed shoe
        skirt = [(foot, 1.9), (foot + .5 * f, 1.9), (foot + 1.0 * f, 1.35), (foot + 2.6 * f, .25)]
        for (y, g), (z, k) in zip(skirt, skirt[1:]):
            loft(M, leg, notched(deep(foot) + g * f, wide(foot) + g * f, .3, .3), y, notched(deep(foot) + k * f, wide(foot) + k * f, .3, .3), z, ACCENT, top=ACCENT if g == k else None)
        for h in (frieze - .3, -7.4 * f):  # a collar where the crosses end
            block(M, leg, -deep(0) - .22, deep(0) + .22, -half - .22, half + .22, h, h + .5, ACCENT, foot=True)
        for e in (1, -1):
            console(leg, e, 0, top, 5.0 * f, 1.7 * f, half * .62)
            if v == P[0] and e < 0 or v == P[-1] and e > 0:
                console(leg, 0, e, top, 5.0 * f, 1.7 * f, 1.3 * f)
                console(leg, 0, e, -2.6 * f, 6.4 * f, 4.6 * f, 1.5 * f)
        # over the cornice its own pedestal, which the cable runs through, and a globe
        for a, w, y0, y1 in ((2.5, 1.6, high, high + .5), (2.1, 1.25, high + .5, high + 2.6), (2.6, 1.6, high + 2.6, high + 3.0)):
            block(M, leg, -a * f, a * f, -w * f, w * f, y0, y1, ACCENT, foot=True)
        c = at.y + high + 3.0
        o.lathe(M, leg.spot, [(1.1 * f, c), (1.1 * f, c + .2 * f), (.55 * f, c + .55 * f), (.5 * f, c + .75 * f), *[(1.25 * f * math.sin(t) + .02, c + 1.95 * f - 1.25 * f * math.cos(t)) for t in np.linspace(.42, math.pi, 10)]], 16, ACCENT)
    # one cornice over all four, in steps
    for y0, y1, out in ((top, top + .5 * f, 1.0), (top + .5 * f, top + 1.1 * f, 1.5), (top + 1.1 * f, top + 1.5 * f, 2.1), (top + 1.5 * f, high, 1.7)):
        block(M, at, -(deep(0) + out * f), deep(0) + out * f, P[0] - half - out * f, P[-1] + half + out * f, y0, y1, ACCENT, foot=True)
    for v, u in zip(P, P[1:]):
        middle = v < 0 < u
        v, u = v + half - .05, u - half + .05
        for e in (1, -1):
            a = e * 1.75 * f
            # the frieze: a band of small crosses between two chords
            n = 4 if middle else 3
            x = np.linspace(v, u, n + 1)
            for h, tall in ((frieze + .25 * f, .5), (top - .3 * f, .6)):
                M.bar(at(a, v, h), at(a, u, h), .5 * f, tall * f, K.BOX)
            for x0, x1 in zip(x, x[1:]):
                for h0, h1 in ((frieze + .4 * f, top - .5 * f), (top - .5 * f, frieze + .4 * f)):
                    M.bar(at(a, x0, h0), at(a, x1, h1), .34 * f, .30 * f, K.LACED)
                if x1 < u:
                    M.bar(at(a, x1, frieze + .4 * f), at(a, x1, top - .5 * f), .34 * f, .30 * f, K.LACED)
            for levels, tip, spring, heel in ((up, 43.9 * f, 37.2 * f, shelf), (down, -8.0 * f, -14.9 * f, -26 * f)):
                if not middle:
                    for y, z in zip(levels, levels[1:]):
                        M.bar(at(a, v, y), at(a, u, z), .5 * f, .72 * f, K.LACED)
                        M.bar(at(a, u, y), at(a, v, z), .5 * f, .72 * f, K.LACED)
                        M.bar(at(a - e * .1, (v + u) / 2, (y + z) / 2 - .75 * f), at(a - e * .1, (v + u) / 2, (y + z) / 2 + .75 * f), 1.3 * f, .5 * f, K.BOX, up=(at.d[0], 0, at.d[1]))  # the plate they cross on
                    for y in levels:
                        M.bar(at(a, v, y), at(a, u, y), .5 * f, .62 * f, K.LACED)
                    continue
                # the pointed arch: a broad rib that runs on down the columns, and open bracing over its shoulders
                w = (u - v) / 2 - .35 * f
                arc = pointed(0, w, heel, spring, tip - spring, 11)
                arc = arc[1:] + arc[:1]
                for (x0, h0), (x1, h1) in zip(arc, arc[1:]):
                    M.bar(at(a, x0, h0), at(a, x1, h1), .55 * f, .85 * f, K.BOX)
                lid = frieze if tip > 0 else -7.0 * f
                if tip < 0:
                    M.bar(at(a, v, lid), at(a, u, lid), .6 * f, .9 * f, K.BOX)
                for g in (1, -1):
                    M.bar(at(a, g * w, lid + .1), at(a, g * w * .60, spring + (tip - spring) * .72), .4 * f, .4 * f, K.LACED)
                    M.bar(at(a, g * w * .97, spring + (tip - spring) * .32), at(a, g * w * .45, lid + .1), .4 * f, .4 * f, K.LACED)
        if not middle:  # low down a shallow arched tie
            for e in (1, -1):
                x = np.linspace(v, u, 7)
                h = down[0] - 1.6 * f + 1.0 * f * (1 - np.abs(np.linspace(-1, 1, 7)) ** 2)
                for k in range(6):
                    M.bar(at(e * 1.75 * f, x[k], h[k]), at(e * 1.75 * f, x[k + 1], h[k + 1]), .5 * f, .6 * f, K.BOX)
    # a gallery round the whole of it over the upper roads, with a railing
    out, side = deep(0) + 1.5 * f, P[-1] + half + 1.5 * f
    for a0, a1, v0, v1 in ((-out, -deep(0), -side, side), (deep(0), out, -side, side), (-out, out, -side, P[0] - half), (-out, out, P[-1] + half, side)):
        block(M, at, a0, a1, v0, v1, shelf - .45, shelf, ACCENT, foot=True)
    rim = [(-out, -side), (out, -side), (out, side), (-out, side)]
    for p0, p1 in zip(rim, rim[1:] + rim[:1]):
        M.bar(at(*p0, shelf + .55), at(*p1, shelf + .55), .05, 1.1, K.RAIL, size=.17)
    stone, trim = (K.ROCK, "#8f887b", .55), (K.STONE, "#a49c8d", .55)
    with wearing(M, BLANK=stone, TRIM=trim):
        v, low_ = P[-1] + 4.5, bed - at.y
        for a0, v0, y0, y1 in ((9.5, v + 1.4, low_, foot - 3.5), (8.3, v, foot - 3.5, foot)):
            if y1 > y0:
                A = [(a0, -v0), (a0, v0), (-a0, v0), (-a0, -v0)]
                loft(M, at, A, y0, A, y1, BLANK, top=TRIM)
                ledge(M, at, A, y1 - 1.0, y1, .4)


def concrete_tower(M, b, s, high, plane, bed, water, more):
    at = Place(b, s)
    leg = float(np.clip(high / 20, .8, 5.5))
    low = bed - at.y
    with wearing(M, ACCENT=M.wear[BLANK]):
        for e in (1, -1):
            loft(M, at.aside(0, e * plane), notched(leg * 1.2, leg * .75, leg * .08, leg * .08), low, notched(leg * .8, leg * .55, leg * .06, leg * .06), high, BLANK, top=BLANK)
        for h in (high * .97, high * .45, -4.5):
            block(M, at, -leg * .7, leg * .7, -plane, plane, h - leg * 1.3, h, BLANK, foot=True)


# ------------------------------------------------------------------------------------------------ stone towers

def pointed(c, half, y0, spring, rise, n=9):
    """An opening with a pointed head, as corners (across, height)."""
    R = (half * half + rise * rise) / (2 * half)
    top = [(half - R + math.sqrt(max(R * R - q * q, 0)), q) for q in np.linspace(0, rise, n)]
    right = [(c + x, spring + q) for x, q in top]
    left = [(c - x, spring + q) for x, q in top[:-1][::-1]]
    return [(c - half, y0), (c + half, y0), *right, *left]


def _on_both(M, at, plate, wall, out, wear):
    """A plate of stone on either face of a wall, standing out from it by `out`."""
    with wearing(M, TRIM=wear):
        for e in (1, -1):
            pierced(M, lambda x, y, z: at(e * z, x, y), (at.d[0] * e, 0, at.d[1] * e), plate, wall + out, wall - .05)


def _stars_and_stripes(M, at, y):
    """The flag on its pole, half out in the wind."""
    M.bar(at(0, 0, y), at(0, 0, y + 9.5), .16, sort=K.ROD)
    X = [(0, 0), (1.1, .16), (2.2, .02), (3.3, .22), (4.2, .12)]
    red, white, blue = ((K.METAL, c, 0) for c in ("#8e2430", "#d8d4cc", "#2b3355"))
    h = 2.3 / 13
    for (a, u), (c, v) in zip(X, X[1:]):
        for i in range(13):
            field = c <= 2.2 and i < 7
            with wearing(M, TRIM=blue if field else white if i % 2 else red):
                z = y + 9.3 - h * i - .05 * a
                for sg in (1, -1):
                    quad(M, [at(a, u + sg * .01, z), at(c, v + sg * .01, z - .05), at(c, v + sg * .01, z - .05 - h), at(a, u + sg * .01, z - h)], (at.n[0] * sg, 0, at.n[1] * sg), TRIM)


# Brooklyn's capital, that each shaft has for itself: shares of its height, and how far it stands out there, metres. A plain block, a hollow curve that flares
# out of it, a slab with a sharp edge below, a low slope on top. Then the wall's own cornice between two of them: metres under the top. Off photographs
HEAD = ((0, .10), (.36, .10), (.48, .17), (.58, .32), (.66, .54), (.72, .80), (.765, 1.06), (.765, 1.30), (.93, 1.30), (1.0, .55))
CORNICE = ((1.95, 0.0), (1.85, .22), (1.45, .22), (1.45, .48), (1.15, .60), (1.15, .85), (.55, 1.0), (.55, 1.25), (.12, 1.25), (0, 1.05))
STRING = ((0, 0), (.10, .34), (.34, .34), (.46, .08))  # the two mouldings that go round shafts and wall alike, one at the capital's foot and one a course lower


BESIDE = 2.0  # a course over two metres is one of smooth stone, this much less high, that lies in the uneven beds of the rough stone next to it
part_of = lambda x: x - np.floor(x)


def bed(k, course):
    """How high the foot of course k lies where the quarry's blocks came uneven. bridges.ts lays them by the same rule, so both know every joint."""
    return (k + (part_of(k * k * .381966 + k * .2173 + .41) - .5) * .26) * course


def beds(lo, hi, course):
    """Courses that reach between two heights: (which, its foot, its top)."""
    k = np.arange(math.floor(lo / course) - 1, math.ceil(hi / course) + 1)
    return [(int(q), float(bed(q, course)), float(bed(q + 1, course))) for q in k if bed(q + 1, course) > lo and bed(q, course) < hi]


def butts(k, course, normal, near, way, lo, hi, rough=False, start=None):
    """The upright joints of course k, on a face that looks along `normal`: how far from `near` along `way` (both on the plan) each lies, between two distances.
    `start`: what the page is told `near` lies at along the wall, where that is not its own place."""
    own = part_of(k * k * .2360679 + k * .5449 + .17)
    n = np.round(np.asarray(normal, float) * 127)  # (as it reaches the page)
    along = np.array([n[1], -n[0]]) / np.hypot(*n)
    mean, at, run = course * (1.5 + 1.2 * own), float(np.dot(near, along)) if start is None else start, float(np.dot(way, along))
    e = np.sort([(lo * run + at) / mean + own * 7.3, (hi * run + at) / mean + own * 7.3])
    q = np.arange(math.ceil(e[0]) - 1, math.floor(e[1]) + 2)
    if rough:  # (blocks as the quarry sent them, some long and some short)
        q = q + (part_of(q * q * .381966 + q * .7549 + k * k * .2360679 + k * .3247) - .5) * .56
    return [float(((x - own * 7.3) * mean - at) / run) for x in q if e[0] <= x <= e[1]]


def _sooted(M, at, first, ledges, most=.55):
    """Rain washes a wall and leaves what hangs over it dirty: the stone laid since corner `first` is darker under each ledge, down to where water drips off, here
    far and there hardly. `ledges`: for places across the bridge, (how high, how strongly, how far down it reaches, metres) of each."""
    P = np.asarray(M.P[first:], float).reshape(-1, 3)
    own = (P[:, [0, 2]] - np.asarray(at.c)) @ np.column_stack([at.d, at.n])
    v, y = own[:, 1], P[:, 1] - at.y
    side = v + .7 * own[:, 0]  # (round a corner the streaks go on, but not the same ones)

    def drawn(x, salt):
        """A slow line by lot, between nought and one."""
        k, r = np.floor(x), x - np.floor(x)
        lot = lambda q: part_of(np.sin(q * 12.9898 + salt * 78.233) * 43758.5453)
        return lot(k) + (lot(k + 1) - lot(k)) * r * r * (3 - 2 * r)
    dirt = np.zeros(len(P))
    for i, (h, strong, reach) in enumerate(ledges(v)):
        below = h - y
        far = reach * (.35 + 2.4 * drawn(side / 1.7, i) ** 2)
        dirt = np.maximum(dirt, np.where(below > -.05, strong * np.exp(-np.maximum(below, 0) / far) * (.45 + .55 * drawn(side / 4.3, i + 9)), 0))
    # and whole stretches of it by which way the weather comes, tens of metres long
    dirt = np.clip(dirt + .30 * drawn(side / 9 + y / 31, 5) * drawn(y / 13 + side / 47, 6), 0, 1)
    for i, (k, stuff) in enumerate(zip(dirt, M.S[first:]), first):
        if stuff in (K.STONE, K.ROCK) and k > .03:
            c = M.C[i]
            rgb = [int(c[q:q + 2], 16) for q in (1, 3, 5)]
            if sum(rgb) > 150:  # (not what is painted black: joints, and the holes the cables go through)
                M.C[i] = "#" + "".join(f"{round(q * (1 - most * k * w)):02x}" for q, w in zip(rgb, (1.0, 1.04, 1.12)))


def gate_tower(M, b, s, high, plane, bottom, water, more):
    """Brooklyn's: three buttressed shafts of rough granite tied by two tall pointed arches, under one heavy cornice."""
    at = Place(b, s)
    W = float(b.wide(s))
    f = high / 48
    first = len(M.C)
    half, deep = 20.75 * f, 8.1 * f  # half its breadth over all and half its thickness, at the top
    mid, bay = 2.75 * f, 10.3 * f  # half the middle shaft, and an opening
    if more.get("gate"):
        half, deep, mid, bay = more["gate"]
    wall = deep * .60  # the arched wall lies back between the shafts
    low = bottom - at.y
    spring, rise = high * .55, bay * .90
    back, cut_ = .95 * f, 2.7 * f  # how far the face stands back beside a buttress, and how deep the recess at either end is
    cy = [e * (mid + bay / 2) for e in (-1, 1)]
    rock, cut = M.wear[BLANK], M.wear[TRIM]
    if more.get("course"):
        M.wear[BLANK] = (*rock[:2], more["course"])
    # rough blocks on the broad faces only: the narrow sides, the wall between the shafts and every bend are cut smooth
    smooth_was = M.wear.get(GILT)
    each = more.get("course") or rock[2]
    M.wear[GILT] = (K.STONE, _shade(rock[1], 1.0), BESIDE + each)
    on_bed = lambda h: min((q for _, *q in beds(at.y + h - each, at.y + h + each, each) for q in q), key=lambda q: abs(q - at.y - h)) - at.y
    skin = lambda broad: BLANK if broad > .8 * f else GILT  # rough blocks run right to the corners, and round them
    head = high * .885
    levels = [(-1.0, 1.0 * f), (high * .28, 1.0 * f), (high * .28 + 1.0 * f, 1.0 * f), (high * .28 + 3.2 * f, .5 * f), (high * .59, .5 * f), (high * .59 + .9 * f, .5 * f), (high * .59 + 2.9 * f, 0.0), (head, 0.0)]
    levels[-1:-1] = [(head - 1.25 * f, 0.0)]  # from here up a course is cut smooth, between two mouldings
    levels[1:-1] = [(on_bed(y), g) for y, g in levels[1:-1]]
    stout = lambda h: float(np.interp(h, *zip(*levels)))  # how much stouter the shafts are at a height
    # the wall between the shafts, and above the arches
    body = shapely.Polygon([(-half + .4, 0), (half - .4, 0), (half - .4, high - .3), (-half + .4, high - .3)])
    heads = [shapely.Polygon(pointed(c, bay / 2, -1, spring, rise)) for c in cy]
    for c, h in zip(cy, heads):  # (and clear of the rough cheeks of the shafts, which show between the smooth stones)
        body = body.difference(h).difference(shapely.box(c - bay / 2 - .05, -2, c + bay / 2 + .05, spring - .01))
    # (in pieces of a course or two, so that rain and soot have corners to darken: `_sooted`)
    cells = [t for _, y, z in beds(at.y + spring - each, at.y + high, each) for v in np.arange(-half, half, 1.1) for q in shapely.get_parts(body.intersection(shapely.box(v, y - at.y, v + 1.1, z - at.y))) if q.geom_type == "Polygon" and q.area > 1e-4 for t in triangles(shapely.geometry.polygon.orient(q, 1.0))]
    for e in (1, -1):
        for t in cells:
            quad(M, [at(e * wall, v, y) for v, y in t], (at.d[0] * e, 0, at.d[1] * e), GILT)
    for c in cy:
        ring = pointed(c, bay / 2, -1, spring, rise, 11)
        for (v0, h0), (v1, h1) in zip(ring[1:], ring[2:] + ring[:1]):  # its reveal, smooth below the springing and cut in wedges above
            if abs(h0 + 1) < .01 and abs(h1 + 1) < .01:
                continue
            if v0 == v1:  # its cheek is smooth right to the corners of the shaft, and there the rough blocks begin
                e = 1 if v0 > c else -1
                for k, y, z in beds(at.y - 1, at.y + spring, each):
                    y, z = max(y - at.y, -1), min(z - at.y, spring)
                    if z > y:
                        far = deep - back + min(stout(y), stout(z)) + .012
                        block(M, at, -far, far, *sorted((v0, v0 + e * .12)), y, z, GILT, foot=True)
                continue
            m = np.array([c - (v0 + v1) / 2, spring - (h0 + h1) / 2 if h0 > spring - .01 and h1 > spring - .01 else 0])
            w = at.n * m[0]
            quad(M, [at(-wall, v0, h0), at(-wall, v1, h1), at(wall, v1, h1), at(wall, v0, h0)], (w[0], m[1], w[1]), GILT)
        # its head in wedge stones, each cut at its outer end to the level courses of the wall it meets, up to a tall keystone under the moulding
        tip = spring + rise
        gate, key = shapely.Polygon(pointed(c, bay / 2, -1, spring, rise, 24)), shapely.box(c - .80 * f, tip - 1.2 * f, c + .80 * f, tip + 2.75 * f)
        R = ((bay / 2) ** 2 + rise ** 2) / bay
        reach = lambda h: math.sqrt(max((R + 1.75 * f) ** 2 - max(h - spring, 0) ** 2, 0)) - R + bay / 2  # how far from the middle the wedges go, at a height
        steps = shapely.union_all([shapely.box(c - k, y - at.y, c + k, z - at.y + .01) for _, y, z in beds(at.y + spring - .5 * f, at.y + tip + 1.2 * f, each) if (k := reach((y + z) / 2 - at.y)) > .3])
        ring = steps.difference(shapely.union_all([gate, key]))
        cuts = np.linspace(0, math.asin(min(1, (rise + .4) / R)), 12)
        _on_both(M, at, shapely.union_all([steps, key]).buffer(.07, join_style="mitre").difference(gate), wall, .012, (K.STONE, _shade(cut[1], .36), WHOLE))  # the shade in the joints round every stone
        for side in (1, -1):
            o_ = c + side * (bay / 2 - R)  # the middle of that side's curve
            ray = lambda t, k: (o_ + side * k * math.cos(t), spring + k * math.sin(t))
            for n_, (t0, t1) in enumerate(zip(cuts, cuts[1:])):
                gap = .022 / R
                stone = shapely.Polygon([ray(t0 + gap, R * .8), ray(t0 + gap, R * 1.6), ray(t1 - gap, R * 1.6), ray(t1 - gap, R * .8)]).intersection(ring).intersection(shapely.box(*((c, 0) if side > 0 else (c - bay * 2, 0)), *((c + bay * 2, high) if side > 0 else (c, high))))
                _on_both(M, at, stone, wall, (.10 + .05 * (n_ % 2)) * f, (K.STONE, _shade(cut[1], (.70, .92, .80)[n_ % 3]), WHOLE))
        _on_both(M, at, key.difference(gate), wall, .42 * f, (K.STONE, _shade(cut[1], 1.22), WHOLE))
        for h0, h1, out in ((2.75, 3.0, .22), (3.0, 3.3, .46), (3.3, 3.42, .30)):  # one moulding right across, from shaft to shaft
            for e in (1, -1):
                block(M, at, *sorted((e * (wall - .1), e * (wall + out * f))), c - bay / 2 - .2, c + bay / 2 + .2, tip + h0 * f, tip + h1 * f, TRIM, foot=True)
        for e in (1, -1):
            v = sorted((c + e * bay / 2, c + e * (bay / 2 - .42 * f)))
            block(M, at, -wall - .75 * f, wall + .75 * f, *v, spring - 1.5 * f, spring + .1, TRIM, foot=True)
    # the plan: three shafts with a buttress up either face, and the outer two with a pair more at the narrow end, a deep recess between
    spots = [(-(mid + bay + half) / 2, (half - mid - bay) / 2), (0.0, mid), ((mid + bay + half) / 2, (half - mid - bay) / 2)]

    def shaft(c, w, g):
        """Corners of one shaft (along, across) from its inner side round to the outer; g: how much stouter it is there than at the top."""
        a, k = deep + g, w * (.72 + .17 * min(g / f, 1))
        w -= .02  # the openings' own smooth cheeks stand just clear of its sides
        if not c:
            q = [(a - back, -w), (a - back, -k), (a, -k), (a, k), (a - back, k), (a - back, w)]
            return q + [(-x, -v) for x, v in q]
        e, k = math.copysign(1, c), w * .74
        o_ = w + .02 + g
        q = [(a - back, -w), (a - back, -k), (a, -k), (a, k + g * .5), (a - back, k + g * .5), (a - back, o_), (deep * .21, o_), (deep * .21, o_ - cut_)]
        return [(x, c + e * v) for x, v in q + [(-x, v) for x, v in q[::-1]]]

    def bulge(q, lo, hi, c):
        """The rough blocks of a shaft stand out from the faces they are set in, each a ragged lump of its own, split off with wedges: a few flat breaks, a sharp bevel
        round them, its lower rim ragged. A block at a corner is one stone that goes round it. (Rounded off, however little, a wall of them was a pile of loaves.)"""
        ways = []
        for (a0, v0), (a1, v1) in zip(q, q[1:] + q[:1]):
            wide = math.hypot(a1 - a0, v1 - v0)
            u = np.array([(a1 - a0), (v1 - v0)]) / max(wide, 1e-6)
            m_ = np.array([u[1], -u[0]])
            if (np.array([(a0 + a1) / 2, (v0 + v1) / 2 - c]) @ m_) < 0:
                m_ = -m_
            rough = wide >= .8 * f and not (abs(a1 - a0) > abs(v1 - v0) and any(abs(abs(v0) - m) < .1 for m in (mid, mid + bay)))  # (not the cheeks of an opening)
            ways.append(((a0, v0), wide, u, m_, rough))
        lot = lambda *k: float(part_of(math.sin(sum(a * b for a, b in zip(k, (12.9898, 78.233, 37.719, 3.1, 1.7)))) * 43758.5453))
        def looks(i):
            """Which way face i looks, which way it runs, and where it begins as the page reckons its joints (butts)."""
            (a0, v0), _, u, m_, _ = ways[i]
            face, right = at.d * m_[0] + at.n * m_[1], at.d * u[0] + at.n * u[1]
            n8 = np.round(face * 127)
            along = np.array([n8[1], -n8[0]]) / np.hypot(*n8)
            return face, right, float(np.dot(right, along)), float(np.dot(at(a0, v0, 0)[[0, 2]], along))
        look = [looks(i) for i in range(len(ways))]
        # a corner stone is one stone: where rough blocks go round a corner their course runs on round it, so its long side and its short one take turns
        joined = [ways[i][4] and ways[i - 1][4] and ways[i - 1][3] @ ways[i][2] < -.5 and look[i][2] * look[i - 1][2] > 0 for i in range(len(ways))]
        arris = lambda k, a, v: .018 + .022 * lot(k, round(a * 1.3 + v, 1), 0)
        @functools.lru_cache(None)
        def begins(k):
            """Where each face begins along course k, so that no joint comes within a hand of a corner."""
            out = [w_[3] for w_ in look]
            for i in range(len(ways)):
                if not ways[i][4] or joined[i]:
                    continue
                row = [i]
                while joined[(row[-1] + 1) % len(ways)] and len(row) < len(ways):
                    row.append((row[-1] + 1) % len(ways))
                best = None
                for shift in np.arange(0, 6, .17):
                    s_, bad, found = look[i][3] + shift, 0, {}
                    for j in row:
                        (a, v), wide, *_ = ways[j]
                        if j != i:
                            s_ += 2 * arris(k, a, v) * look[j][2]
                        found[j] = s_
                        q = butts(k, each, look[j][0], (0, 0), look[j][1], 0, wide, True, s_)
                        bad += sum(x < .2 or x > wide - .2 for x in q)
                        s_ += wide * look[j][2]
                    if best is None or bad < best[0]:
                        best = bad, found
                    if not bad:
                        break
                for j, s_ in best[1].items():
                    out[j] = s_
            return out
        for i, ((a0, v0), wide, u, m_, rough) in enumerate(ways):
            if not rough:
                continue
            # does the wall turn away from us at its ends, and are there rough blocks round the corner as well?
            before, after = ways[i - 1], ways[(i + 1) % len(ways)]
            turns = [before[3] @ u < -.5, after[3] @ u > .5]
            goes = [turns[0] and before[4], turns[1] and after[4]]
            face, right, run, _ = look[i]
            for k, y, z in beds(at.y + lo, at.y + hi, each):
                y, z = max(y - at.y, lo), min(z - at.y, hi)
                if z - y < .25:
                    continue
                ends = sorted(q for q in butts(k, each, face, (0, 0), right, .14, wide - .14, True, begins(k)[i]))
                edge = [arris(k, *q_) if t else 0. for t, q_ in zip(turns, ((a0, v0), (a0 + u[0] * wide, v0 + u[1] * wide)))]
                run_on = begins(k)[i]
                near = y < 14  # (what nobody can walk up to is one plate)

                def facet(corners, towards, lit=0.):
                    """Three or four corners (along, up, out of the wall), flat to its edges; `lit`: how far its light is taken from the face's."""
                    P = np.array([[a0 + u[0] * x + m_[0] * o_, v0 + u[1] * x + m_[1] * o_] for x, _, o_ in corners])
                    P = np.asarray(at.c) + P[:, :1] * at.d + P[:, 1:] * at.n
                    P = np.column_stack([P[:, 0], [at.y + h for _, h, _ in corners], P[:, 1]])
                    n = np.cross(P[1] - P[0], P[2] - P[0])
                    if (size := np.linalg.norm(n)) < 1e-7:
                        return
                    n = n / size * (1 if n @ towards > 0 else -1) + lit * out3
                    n /= np.linalg.norm(n)
                    grid = [0, 1, 3, 2] if len(P) == 4 else [0, 1, 2, 2]
                    _sheet(M, P[grid].reshape(2, 2, 3), np.broadcast_to(n, (2, 2, 3)), np.array([run_on + corners[q][0] * run for q in grid]).reshape(2, 2), BLANK)
                out3 = np.array([face[0], 0, face[1]])
                for i_, (x0, x1) in enumerate(zip([0, *ends], [*ends, wide])):
                    if x1 - x0 < .02:
                        continue
                    r = lambda s: lot(k, i_, s, a0, v0)
                    turn = [bool(i_ == 0 and turns[0]), bool(i_ == len(ends) and turns[1])]
                    # how far it stands out at either end: where it goes round a corner as far as on the other side, and there no bevel but a sharp edge
                    stand = [edge[e] if t else .012 + .034 * r(e) for e, t in enumerate(turn)]
                    if turn[0] != turn[1]:
                        stand[turn[0]] = stand[1 - turn[0]] + .012 * (r(2) - .5)
                    l_ = [x0 - edge[0] if turn[0] and goes[0] else x0, x1 + edge[1] if turn[1] and goes[1] else x1]
                    cut_in = [0 if t else min(.04 + .08 * r(4 + e), (x1 - x0) * .3) for e, t in enumerate(turn)]
                    a_, b_ = l_[0] + cut_in[0], l_[1] - cut_in[1]
                    n_ = max(1, round((b_ - a_) / .30)) if near else 1
                    X = np.linspace(a_, b_, n_ + 1)
                    X[1:-1] += [(r(20 + q) - .5) * .16 for q in range(n_ - 1)]
                    corner = lambda e, s: lot(k, round((a0 + u[0] * wide * -e) * 1.3 + v0 + u[1] * wide * -e, 1), s)
                    pick = lambda q, s: corner(0, s) if q == 0 and turn[0] else corner(-1, s) if q == n_ and turn[1] else r(40 + q * 3 + s)
                    low = [y + .02 + .11 * pick(q, 1) ** 2 for q in range(n_ + 1)]  # its lower rim is ragged, its upper one nearly straight
                    top = [z - .02 - .05 * pick(q, 2) for q in range(n_ + 1)]
                    D = np.interp(X, [a_, b_], stand)
                    mid_ = [(low[q] + top[q]) / 2 + (0 if q in (0, n_) else (r(80 + q) - .5) * .3 * (z - y)) for q in range(n_ + 1)]
                    deep_ = [D[q] + (0 if q in (0, n_) and turn[q > 0] else .016 * r(90 + q)) for q in range(n_ + 1)]
                    for q in range(n_):
                        w = q + 1
                        # its face: two flat breaks above and two below, or one plate
                        for h0, h1, o0, o1 in ((low, mid_, D, deep_), (mid_, top, deep_, D)) if near else ((low, top, D, D),):
                            A, B, C, E = (X[q], h0[q], o0[q]), (X[w], h0[w], o0[w]), (X[w], h1[w], o1[w]), (X[q], h1[q], o1[q])
                            if not near:
                                facet((A, B, C, E), out3)
                            elif r(60 + q) < .5:
                                facet((A, B, C), out3), facet((A, C, E), out3)
                            else:
                                facet((A, B, E), out3), facet((B, C, E), out3)
                        facet(((X[q], y, 0), (X[w], y, 0), (X[w], low[w], D[w]), (X[q], low[q], D[q])), out3 - (0, .3, 0), .7)  # (a broken rim leaves a wedge of shade; lit by itself it was a black hole)
                        facet(((X[q], z, 0), (X[w], z, 0), (X[w], top[w], D[w]), (X[q], top[q], D[q])), out3 + (0, .3, 0))
                    for e, q, x_, way in ((0, 0, x0, -1), (1, n_, x1, 1)):
                        if not turn[e]:
                            for h0, h1, o0, o1, r0, r1 in ((low[q], mid_[q], D[q], deep_[q], y, mid_[q]), (mid_[q], top[q], deep_[q], D[q], mid_[q], z)):
                                facet(((x_, r0, 0), (X[q], h0, o0), (X[q], h1, o1), (x_, r1, 0)), out3 + np.array([right[0], 0, right[1]]) * way * .3)
                            facet(((x_, y, 0), (X[q], y, 0), (X[q], low[q], D[q])), out3)
                            facet(((x_, z, 0), (X[q], z, 0), (X[q], top[q], D[q])), out3)
                        elif not goes[e]:  # where smooth stone begins round the corner, its end shows
                            quad(M, [at(a0 + u[0] * x + m_[0] * o_, v0 + u[1] * x + m_[1] * o_, h) for x, h, o_ in ((x_, low[q], 0), (x_, low[q], D[q]), (x_, top[q], D[q]), (x_, top[q], 0))], (way * right[0], 0, way * right[1]), GILT)

    def whole(g, tie):
        """All three with the wall that ties them, as one outline; the notch at either end stays open."""
        P = shapely.union_all([shapely.Polygon(shaft(c, w, g)) for c, w in spots] + [shapely.box(-tie, -half + cut_ + .2, tie, half - cut_ - .2)])
        return np.asarray(shapely.geometry.polygon.orient(P, 1.0).exterior.coords)[:-1]
    plain = {2, 5, 7}  # at each offset a tall band is cut smooth, at the upper one a few courses under the slope as well
    for c, w in spots:
        for i, ((y, g), (z, k)) in enumerate(zip(levels, levels[1:])):
            loft(M, at, shaft(c, w, g), y, shaft(c, w, k), z, GILT if i in plain or g != k else skin)
            if i not in plain and g == k:
                bulge(shaft(c, w, g), y, z, c)
    # the head: every shaft has its own capital that turns all its corners, and the wall between them a cornice of its own
    up = high - head

    def swelled(q, out):
        """An outline whose sides run along or across, pushed outwards, corner for corner."""
        q = np.asarray([a for a, z in zip(q, q[1:] + q[:1]) if np.hypot(*np.subtract(z, a)) > 1e-6], float)
        turn = np.sign(sum(a[0] * z[1] - z[0] * a[1] for a, z in zip(q, np.roll(q, -1, 0))))
        e = np.roll(q, -1, 0) - q
        n = np.column_stack([e[:, 1], -e[:, 0]]) / np.hypot(*e.T)[:, None] * turn
        flat = np.abs((n * np.roll(n, 1, 0)).sum(1)) > .5  # (a corner that is none)
        return [tuple(v) for v in q + (n + np.roll(n, 1, 0) * ~flat[:, None]) * out]

    def stepped(q, profile, y, way=1):
        """A moulding round an outline: `profile` says how far up and how far out, and where it leaps outwards or back it is closed level."""
        for n_, ((h0, o0), (h1, o1)) in enumerate(zip(profile, profile[1:])):
            if h0 != h1:
                before, after = profile[n_ - 1] if n_ else (h0, -1), profile[n_ + 2] if n_ + 2 < len(profile) else (h1, -1)
                loft(M, at, swelled(q, o0 * f), y + way * h0, swelled(q, o1 * f), y + way * h1, TRIM, top=TRIM if after[0] == h1 and after[1] < o1 else None, foot=TRIM if before[0] == h0 and before[1] < o0 else None)
    across = [(-wall, -half + cut_ + .2), (wall, -half + cut_ + .2), (wall, half - cut_ - .2), (-wall, half - cut_ - .2)]
    for c, w in spots:
        stepped(shaft(c, w, 0.0), [(h * up, o) for h, o in HEAD], head)
    stepped(across, CORNICE, high - .02, -1)
    for y in (head, levels[-2][0]):
        for q in [across, *(shaft(c, w, 0.0) for c, w in spots)]:
            stepped(q, STRING, y - .05)
    for p in plane if isinstance(plane, tuple) else (plane,):  # a rail round the hatch over each saddle
        for e in (1, -1):
            q = [(-1.6, e * p - 1.1), (1.6, e * p - 1.1), (1.6, e * p + 1.1), (-1.6, e * p + 1.1)]
            for p0, p1 in zip(q, q[1:] + q[:1]):
                M.bar(at(*p0, high), at(*p0, high + 1.05), .05, sort=K.BAR)
                for h in (.55, 1.05):
                    M.bar(at(*p0, high + h), at(*p1, high + h), .045, sort=K.BAR)
    more["_head"] = shapely.union_all([shapely.Polygon(swelled(shaft(c, w, 0.0), HEAD[0][1] * f)) for c, w in spots])  # the smooth block of its head, where the cables go in
    if more.get("flag"):
        _stars_and_stripes(M, at.aside(0, 0), high)
    inside = lambda v: (np.abs(np.abs(v) - mid - bay / 2) < bay / 2 + .1)
    ledges = lambda v: [(np.full(len(v), head), 1.0, 2.6), (np.full(len(v), head + .70 * up), .8, 1.0), (np.where(inside(v), spring + rise + 2.75 * f, -99.0), .9, 1.9), (np.where(inside(v), high - 1.85, -99.0), 1.1, 1.6)]
    _sooted(M, at, first, ledges)
    # under the road the same plan carried down, the openings walled up, stouter by a long slope at each offset
    drop = -1.0 - low
    if drop > 2:
        tie = wall + 1.0 * f
        lv = [(-1.0, 1.0), (-1.0 - drop * .34, 1.0), (-1.0 - drop * .34 - 1.8, 1.6), (-1.0 - drop * .70, 1.6), (-1.0 - drop * .70 - 1.8, 2.3), (low, 2.3)]
        for (y, g), (z, k) in zip(lv, lv[1:]):
            if y > z:
                loft(M, at, whole(k * f, tie + (k - 1) * f), z, whole(g * f, tie + (g - 1) * f), y, skin if g == k else GILT, top=TRIM if y == -1.0 else None)
        grow = lambda out: np.asarray(shapely.geometry.polygon.orient(shapely.Polygon(whole(1.0 * f, tie)).buffer(out * f, join_style="mitre"), 1.0).exterior.coords)[:-1]
        for y, z, out in ((-3.4, -2.7, .3), (-2.7, -1.6, .7), (-1.6, -1.2, .4)):  # the one heavy moulding, at the road
            loft(M, at, grow(out), y, grow(out), z, TRIM, top=TRIM, foot=TRIM)
    M.wear |= {BLANK: rock, TRIM: cut}
    if smooth_was is not None:
        M.wear[GILT] = smooth_was


# ------------------------------------------------------------------------------------------------ decks that hang

def stiffen(M, b, s0, s1, v, low, high, panel, w, web="warren", chord=None, sort=K.LACED, waist=None):
    """A truss along the deck at one offset, from `low` to `high` over it: chords, posts, and what goes between them. `waist`: a chord between, to which
    flat bars cross from above and from below, on pins through plates."""
    n = max(2, 2 * round((s1 - s0) / panel / 2))
    s = np.linspace(s0, s1, n + 1)
    c, y = b.at(s, v), b.deck(s)
    P = lambda i, h: (float(c[i][0]), float(y[i] + h), float(c[i][1]))
    chord = chord or (w * 1.5, w * 1.8)
    for i in range(n):
        M.bar(P(i, low), P(i + 1, low), *chord, K.LACED)
        M.bar(P(i, high), P(i + 1, high), *chord, K.LACED)
        if web == "warren":
            M.bar(*((P(i, low), P(i + 1, high)) if i % 2 else (P(i, high), P(i + 1, low))), w, w * .85, sort)
        else:
            for h0, h1 in ((low, waist), (waist, high)) if waist else ((low, high),):
                M.bar(P(i, h0), P(i + 1, h1), .045, .12, K.BAR)
                M.bar(P(i, h1), P(i + 1, h0), .045, .12, K.BAR)
            if waist:
                a, z = np.array(P(i, waist)), np.array(P(i + 1, waist))
                g = (z - a) / max(np.linalg.norm(z - a), 1e-3)
                M.bar(a, z, chord[0] * .7, .26, K.BOX)
                M.bar(a - g * .36 + (0, .10, 0), a + g * .36 + (0, .10, 0), chord[0] * .8, .42, K.BOX)
        M.bar(P(i, low), P(i, high), w * .8, w * .8, sort)
        if w > .3:  # gussets where they meet
            for h, sg in ((low, 1), (high, -1)):
                d = np.subtract(P(i + 1, 0), P(i, 0))
                d = d / np.linalg.norm(d)
                q = np.array(P(i, h + sg * w * .8))
                M.bar(q - d * w * 1.5, q + d * w * 1.5, chord[0] * 1.03, w * 1.9)
    return s


def under(M, b, s, edge, low, high, w, brace=True, sway=False):
    """The floor beams from truss to truss, and flat bracing between the lower chords. `sway`: frames across, at every beam, as well."""
    for i, q in enumerate(s):
        l, r, y = b.at(q, -edge), b.at(q, edge), float(b.deck(q))
        top = min(high, -.35)
        M.bar((l[0], top + y - .85, l[1]), (r[0], top + y - .85, r[1]), .42, 1.5, K.ROLLED)
        if sway:
            m = b.at(q)
            for c in (l, r):
                M.bar((c[0], y + low, c[1]), (m[0], top + y - 1.5, m[1]), w * .55, w * .6, K.BOX)
        if brace and low < -3:
            M.bar((l[0], y + low, l[1]), (r[0], y + low, r[1]), w, w, K.OPEN)
            if i + 1 < len(s):
                z = float(b.deck(s[i + 1]))
                m0, m1 = b.at(q), b.at(s[i + 1])
                for e in (-1, 1):
                    a, c = b.at(q, e * edge), b.at(s[i + 1], e * edge)
                    p0, p1 = ((a[0], y + low, a[1]), (m1[0], z + low, m1[1])) if i % 2 == 0 else ((m0[0], y + low, m0[1]), (c[0], z + low, c[1]))
                    M.bar(p0, p1, w, w * .8, K.OPEN)


def _across(b, q, v):
    """b.at, with a distance from the middle of its own for every place along."""
    return np.stack([np.interp(q, b.s, b.c[:, i]) + np.interp(q, b.s, b.n[:, i]) * v for i in (0, 1)], -1)


def _beside(b, q, every) -> dict:
    """What a rope is told that hangs one of many close together: which way the next one is and how far, so that rows of them seen aslant stay lines (bridges.ts)."""
    if every >= 4:
        return {}
    d = Place(b, q).d
    return dict(up=(d[0], 0, d[1]), size=every)


def hung(M, b, cable, s0, s1, every, plane, foot, ropes, r, aside=None, bare=()):
    """Hangers from a cable, y = cable(s), to the deck. `aside`: how far out the cable lies there. `bare`: (where, how near) no rope hangs, inside a tower."""
    n = max(1, round((s1 - s0) / every))
    for q in np.linspace(s0, s1, n + 1)[1:-1]:
        h, y = float(cable(q)), float(b.deck(q)) + foot
        if h - y < .5 or any(abs(q - t) < k for t, k in bare):
            continue
        over = float(aside(q, plane)) if aside else plane
        for da, dv in ropes:
            p, t = b.at(q + da, plane + dv), b.at(q + da, over + dv)
            M.bar((p[0], y, p[1]), (t[0], h, t[1]), 2 * r, sort=K.ROPE, kind=IRON, **_beside(b, q, every))  # (close ones know how far the next is, and which way)
        if len(ropes) > 1:  # the band they hang from
            d = 1.1 if every > 8 else .35
            a, c = b.at(q - d / 2, over), b.at(q + d / 2, over)
            M.bar((a[0], float(cable(q - d / 2)), a[1]), (c[0], float(cable(q + d / 2)), c[1]), b.more["_r"] * 2.5, sort=K.ROD, kind=SHEET)
        elif b.more["_r"] > .15:  # at every rope a collar bolted round the cable, and under it, on a lug, the fork and the socket that the rope ends in
            up = b.more["_r"]
            ring = lambda x0, x1, wide: M.bar(*((float(p[0]), float(cable(x)), float(p[1])) for x in (x0, x1) for p in (b.at(x, over),)), wide, sort=K.ROD, kind=SOCKET)
            ring(q - .17, q + .17, up * 2.4)
            for x in (q - .17, q - .02, q + .13):  # its flanges, three fingers wider than the cable, which is what one sees of it from the river
                ring(x, x + .04, up * 2.84)
            M.bar((t[0], h + up * 1.1, t[1]), (t[0], h + up * 1.1 + .13, t[1]), .07, .20, K.BAR, kind=SOCKET)
            foot_ = lambda h0, h1, *wide, **k: M.bar((t[0], h - h1, t[1]), (t[0], h - h0, t[1]), *wide, kind=SOCKET, **k)
            foot_(up * 1.1, up * 1.1 + .20, .06, .15, sort=K.BAR)
            foot_(up * 1.1 + .14, up * 1.1 + .34, .15, sort=K.ROD)
            foot_(up * 1.1 + .34, up * 1.1 + .62, .095, sort=K.ROD)


def suspension(M, b, where, rng):
    """Two towers, the cables between them, the hangers, and a deck stiff enough to walk on in a wind."""
    from . import spans as S
    L, more = b.length, b.more
    t0, t1, back = S._main(b, .22, 1300)
    main = t1 - t0
    high = more.get("tower") or (more["legs"][2] if "legs" in more else float(np.clip(main / 9, 6, 160)))
    W = float(np.median(b.half))
    planes = more.get("planes") or (W + .7,)
    low, top = more.get("truss") or (-float(np.clip(main / 150, 2.2, 8.0)), -.35)
    panel = more.get("panel") or 7.6
    r = (more.get("cable") or float(np.clip(main / 1400, .2, .92))) / 2
    more["_r"] = r
    every = more.get("every") or (15.24 if main > 600 else 6.0)
    ropes = [(da, dv) for da in (-.16, .16) for dv in (-.40, .40)] if every > 8 else [(0, 0)]
    water = more.get("water", -1e4) if more.get("on") is not None else -1e4
    style = more.get("towers") or "steel"
    crest = {q: float(b.deck(q)) + high + {"stone": -.6, "lattice": 1.5}.get(style, .2) for q in (t0, t1)}
    near = more.get("near") or 2.6  # how far over the deck the cable hangs in the middle
    sag = max(((crest[t0] + crest[t1]) / 2 - float(b.deck((t0 + t1) / 2)) - near), 2.0)
    foot = more.get("land") or 1.4

    def cable(q):
        q = np.asarray(q, float)
        u = (q - t0) / main
        mid = crest[t0] * (1 - u) + crest[t1] * u - 4 * sag * u * (1 - u)
        out = mid
        for a, z, on in ((t0, t0 - back, q < t0), (t1, t1 + back, q > t1)):
            f = np.clip((q - a) / (z - a), 0, 1.2)
            y = crest[a] * (1 - f) + (float(b.deck(np.clip(z, 0, L))) + foot) * f - 4 * sag * (back / main) ** 2 * f * (1 - f)
            out = np.where(on, y, out)
        return out

    lowest = float(cable(np.linspace(t0, t1, 99)).min())

    def aside(q, v):
        """How far from the middle a cable hangs there: Roebling's lie over the trusses at midspan and draw to the middle of the masonry on their way up."""
        if not more.get("lean"):
            return np.full(np.shape(q), float(v))
        up = more["lean"][int(np.argmin(np.abs(np.subtract(planes, abs(v)))))]
        q = np.asarray(q, float)
        full = np.where(q < (t0 + t1) / 2, crest[t0], crest[t1])
        return v + (math.copysign(up, v) - v) * np.clip((cable(q) - lowest) / (full - lowest), 0, 1)

    def hangs(q, v, y):
        """How far from the middle the hanger at q is, at height y: from over the truss at its foot in to the cable."""
        base = float(b.deck(q)) + (top if top < 0 else 0)
        return v + (float(aside(q, v)) - v) * float(np.clip((y - base) / max(float(cable(q)) - base, .1), 0, 1))

    ends = (max(t0 - back, .5), min(t1 + back, L - .5))
    paint = M.wear[ACCENT][1]
    M.wear |= {SHEET: (K.METAL, more.get("cables") or paint, 0), IRON: (K.METAL, more.get("ropes") or paint, 0)}
    M.wear |= {SOCKET: (K.METAL, _shade(more.get("cables") or paint, 1.16), 0)}
    if more.get("stays"):
        M.wear |= {GILT: (K.METAL, more["stays"], 0), PITCHED: (K.METAL, "#4b443b", 0)}
    lengths = lambda a, z: np.linspace(a, z, max(6, round((z - a) / (7.6 if main > 600 else 4))) + 1)
    for p in planes:
        for e in (1, -1):
            v = e * p
            for a, z in ((ends[0], t0), (t0, t1), (t1, ends[1])):
                q = lengths(a, z)
                c, y = _across(b, q, aside(q, v)), cable(q)
                pts = np.column_stack([c[:, 0], y, c[:, 1]])
                S.rope(M, pts, r, kind=SHEET, sort=K.CABLE)
                if r > .15:  # the ropes that whoever paints it holds on to
                    for dv in (-r - .12, r + .12):
                        k = np.linspace(a, z, max(4, round((z - a) / 15.24)) + 1)
                        g, h = _across(b, k, aside(k, v) + dv), cable(k) + r + 1.05
                        S.rope(M, np.column_stack([g[:, 0], h, g[:, 1]]), .014)
                        for (x, zz), yy in zip(g[1:-1], h[1:-1]):
                            M.bar((x, yy - 1.05 - r * .3, zz), (x, yy, zz), .03, sort=K.BAR)
                hung(M, b, cable, a, z, every, v, top if top < 0 else 0, ropes, .034 if every > 8 else .024, aside, [(t, more["gate"][1] + .25) for t in (t0, t1)] if more.get("gate") else ())
            if more.get("stays"):  # Roebling's extra ropes, fanned out from the towers
                for t in (t0, t1):
                    for sg in (-1, 1):
                        out = more["gate"][1] - .6 if more.get("gate") else 1.2  # they come out of the stone close under the cable, the longest on top
                        fan = np.arange(4.6, .25 * main, 4.6)
                        for i, d in enumerate(fan):
                            q = t + sg * d
                            if ends[0] < q < ends[1] and d > out + 1:
                                v0 = float(aside(t + sg * out, v))
                                p0, p1 = b.at(t + sg * out, v0), b.at(q, v)
                                h0, h1 = float(cable(t + sg * out)) - r - .30 - .035 * (len(fan) - i), float(b.deck(q)) + max(top, 0)
                                part = next(p for p in ((ends[0], t0), (t0, t1), (t1, ends[1])) if p[0] <= (t + sg * out) <= p[1])
                                m = max(1, round((part[1] - part[0]) / every))
                                path = [(p0[0], h0, p0[1])]
                                for x in np.linspace(*part, m + 1)[1:-1][::sg]:  # tied to every hanger they cross, where it hangs
                                    u = (x - t - sg * out) / (q - t - sg * out)
                                    if .02 < u < .96 and abs(x - t) > (more["gate"][1] + .25 if more.get("gate") else 0):
                                        y = h0 + (h1 - h0) * u
                                        c = b.at(x, hangs(x, v, y))
                                        path.append((c[0], y, c[1]))
                                        M.bar((c[0], y - .055, c[1]), (c[0], y + .055, c[1]), .085, sort=K.ROD, kind=PITCHED)
                                path.append((p1[0], h1, p1[1]))
                                for a_, c_ in zip(path, path[1:]):  # they draw together towards the tower, and each stretch knows how close its neighbours are there
                                    part_ = (h0 - (a_[1] + c_[1]) / 2) / max(h0 - h1, .1)
                                    M.bar(a_, c_, .042, sort=K.ROPE, kind=GILT, **_beside(b, t, min(max(4.6 * part_, .12), 3.9)))

    make = {"stone": gate_tower, "deco": deco_tower, "concrete": concrete_tower, "lattice": lattice_tower}.get(style, steel_tower)
    for t in (t0, t1):
        make(M, b, t, high, planes if style in ("stone", "lattice") else planes[0], S._bed(b, t), water, more)

    if (head := more.pop("_head", None)) is not None:  # where the cables go into a tower of stone
        for t in (t0, t1):
            at = Place(b, t)
            for v_ in [e * p for p in planes for e in (1, -1)]:
                for e in (1, -1):  # through a round hole in one great stone, a hand wider than itself, and out again on the far side
                    a = head.intersection(shapely.LineString([(0, (v := float(aside(t, v_)))), (60, v)])).bounds[2]
                    q = lengths(*next(p for p in ((ends[0], t0), (t0, t1), (t1, ends[1])) if p[0] <= t + e * a <= p[1]))
                    v, h, way = float(np.interp(t + e * a, q, aside(q, v_))), float(np.interp(t + e * a, q, cable(q))) - at.y, (at.d[0] * e, 0, at.d[1] * e)
                    P = lambda x, y, z: at(e * (a + z), v + x, h + y)
                    with wearing(M, TRIM=(K.STONE, M.wear[TRIM][1], WHOLE)):
                        pierced(M, P, way, shapely.box(-.72, -.62, .72, .70).difference(shapely.Point(0, 0).buffer(r + .10, quad_segs=6)), .10, -.02)
                    with wearing(M, TRIM=(K.METAL, "#14120f", 0)):
                        pierced(M, P, way, shapely.Point(0, 0).buffer(r + .13, quad_segs=6), .012, 0)
    # the trusses, over the whole of what hangs
    w = float(np.clip((top - low) / 11, .22, .72))
    outer = planes[0]
    if more.get("prom"):
        n, paint = len(M.members), M.wear[ACCENT][1]
        with wearing(M, ACCENT=(K.PLATE, paint, RUSTY)):
            _brooklyn_deck(M, b, ends, panel, more)
        M.members[n:] = [(*m[:11], RUSTY) if m[8] in (K.BOX, K.LACED, K.OPEN, K.ROLLED) and m[9] == paint else m for m in M.members[n:]]
    else:
        for v in [e * p for p in planes for e in (1, -1)]:
            s = stiffen(M, b, *ends, v, low, top, panel, w, more.get("web") or "warren")
        if len(planes) > 1:  # roads on top of the trusses, either side
            q = S._stations(b)
            for e in (1, -1):
                S.beam(M, b, q, *sorted((e * (planes[1] + .5), e * (outer - .5))), top - .75, top - .15, ACCENT)
                for v in (planes[1] + .7, outer - .7):
                    S.panel(M, b, q, e * v, top - .15, top + .95, K.FENCE)
        under(M, b, s, outer, low, top, w * .8, sway=style == "deco")
        q = S._stations(b)
        S.lie(M, b, q, lambda k: -b.wide(k), lambda k: b.wide(k), -.3, ACCENT if style == "deco" else LEVEL, up=False)
        for v0, v1, _ in S.both(b, -.05, .3):
            S.beam(M, b, q, v0, v1, -.55, S.KERB if b.road is not None and not b.rail else .02, ACCENT)
        for e in (1, -1):
            S.panel(M, b, q, lambda k: e * (b.wide(k) - .14), .1, 1.42, K.RAIL, size=.17 if style == "deco" else .14)
            if b.road is not None and W > 9 and not b.rail:
                edge = b.road[1] if e > 0 else b.road[0]
                S.panel(M, b, q, lambda k: edge + e * .2, S.KERB, 1.0, K.FENCE)
        if style == "deco":
            _golden_gate_rails(M, b, q, ends)
        if more.get("lamps"):
            _lamps(M, b, ends, more)
    if style == "deco":
        _golden_gate_ends(M, b, t0 - back, t1 + back, outer, rng)
    else:
        for q in ends:
            q = float(np.clip(q, 6, L - 6))
            if style != "stone":
                at = Place(b, q)
                block(M, at, -9, 9, -outer - 2, outer + 2, S._bed(b, q) - at.y, -.6, BLANK)
        S._approach(M, b, ends[0] - 9, ends[1] + 9, 1.6, rng)
        for a, z in ((0, ends[0]), (ends[1], L)):
            if z - a > 20:
                for e in (1, -1):
                    s = stiffen(M, b, a, z, e * (outer - .6), -min(3.2, -low if low < 0 else 3), -.4, 5.5, .3)
                under(M, b, s, outer - .6, -2.5, -.4, .3, brace=False)


def _handrail(M, p, q, posts=True):
    """The Golden Gate's: a deep box with rivets in pairs along its sides and a back rounded like a loaf, on posts with a pointed cap. p and q lie at its top."""
    p, q = np.asarray(p, float), np.asarray(q, float)
    M.bar(p - (0, .15, 0), q - (0, .15, 0), .30, .23, K.BOX)
    d = (q - p)[[0, 2]] / max(float(np.hypot(*(q - p)[[0, 2]])), 1e-6)
    n = np.array([-d[1], 0, d[0]])
    back = np.array([(.158, -.050), (.160, -.028), (.145, -.004), (.105, .020), (.050, .040), (0, .046)])  # painted steel plate bent over it
    back = np.concatenate([back, back[-2::-1] * (-1, 1)])
    t = np.gradient(back, axis=0)
    lie = np.stack([[e + n * x + (0, y, 0) for x, y in back] for e in (p, q)])
    up = np.stack([[(n * -b + (0, a, 0)) * -1 / math.hypot(a, b) for a, b in t]] * 2)
    o.sheet(M, lie, up, ACCENT)
    if posts:
        M.bar(p - (0, 1.42, 0), p + (0, .05, 0), .27, .27, K.BOX)
        M.bar(p - (0, 1.42, 0), p - (0, 1.375, 0), .44, .44, K.BAR)  # on a plate bolted to the footway
        o.lathe(M, (float(p[0]), float(p[2])), [(.215, float(p[1]) + .03), (.215, float(p[1]) + .07), (.03, float(p[1]) + .17), (0, float(p[1]) + .17)], 4, ACCENT, start=math.pi / 4)


def _golden_gate_rails(M, b, q, ends):
    """The handrail over the bars at either edge, and the barrier that a machine moves over between the ways: steel boxes a metre long, pinned in a chain."""
    k = np.arange(ends[0] + 1, ends[1] - 1, 7.62)
    for e in (1, -1):
        at = [Place(b, t, e * (float(b.wide(t)) - .14)) for t in k]
        for a, z in zip(at, at[1:]):
            _handrail(M, a(0, 0, 1.5), z(0, 0, 1.5))
    with wearing(M, ACCENT=(K.CONCRETE, "#a9a79f", 0)):
        t = np.arange(ends[0] + 2, ends[1] - 2, 1.0)
        c, y = b.at(t, 0.0), b.deck(t)
        for i in range(len(t) - 1):
            p, z = np.array([c[i][0], y[i], c[i][1]]), np.array([c[i + 1][0], y[i + 1], c[i + 1][1]])
            z = p + (z - p) * .96
            M.bar(p + (0, .15, 0), z + (0, .15, 0), .33, .26, K.BAR)
            M.bar(p + (0, .50, 0), z + (0, .50, 0), .17, .46, K.BAR)
            M.bar(p + (0, .77, 0), z + (0, .77, 0), .30, .10, K.BAR)


def _lamps(M, b, ends, more):
    """The Golden Gate's lamp posts: a fluted shaft with a short arm over the road."""
    edge = max(abs(b.road[0]), abs(b.road[1])) + .5 if b.road else float(np.median(b.half)) - .4
    for i, q in enumerate(np.arange(ends[0] + 12, ends[1], 45.7)):
        for e in (1, -1):
            at = Place(b, q + (22.8 if e > 0 else 0) if q + 23 < ends[1] else q)
            M.bar(at(0, e * edge, .1), at(0, e * edge, 1.3), .34, sort=K.BAR)
            M.bar(at(0, e * edge, 1.3), at(0, e * edge, 7.4), .19, .19, K.BAR)
            M.bar(at(0, e * edge, 7.3), at(0, e * (edge - 1.0), 7.9), .16, .16, K.BAR)
            M.bar(at(0, e * (edge - .9), 7.88), at(0, e * (edge - 2.3), 7.88), .36, .22, K.BAR)


def _golden_gate_ends(M, b, a, z, plane, rng):
    """Beyond the anchorages: concrete pylons either side of the road, the steel arch over Fort Point, and viaducts on steel legs."""
    from . import spans as S

    def pylon(s, tall=7.0):
        if not 4 < s < b.length - 4:
            return
        at = Place(b, s)
        low = S._bed(b, s) - at.y
        for e in (1, -1):
            leg = at.aside(0, e * (plane + 1.6))
            for a_, v_, y0, y1 in ((6.4, 4.4, low, -9.0), (5.7, 3.8, -9.0, tall - 4), (5.0, 3.2, tall - 4, tall), (3.9, 2.4, tall, tall + 1.6)):
                if y1 > y0:
                    q = notched(a_, v_, .45, .45)
                    loft(M, leg, q, y0, q, y1, BLANK, top=BLANK)
        block(M, at, -4.4, 4.4, -plane + 1.0, plane - 1.0, low, -3.2, BLANK)

    def viaduct(p, q):
        if q - p < 12:
            return
        for e in (1, -1):
            s = stiffen(M, b, p, q, e * (plane - 1.2), -7.4, -.4, 7.6, .5)
        under(M, b, s, plane - 1.2, -7.4, -.4, .4)
        for t in S._stands(b, 38, p, q):
            at = Place(b, t)
            low = S._bed(b, t) - at.y
            if -7.4 - low < 6:
                continue
            for h in (1, -1):
                for e in (1, -1):
                    M.bar(at(h * 5.5, e * (plane + 1.2), low), at(h * 4, e * (plane - 1.2), -7.4), 1.1, 1.1, K.LACED)
            n = max(1, round((-7.4 - low) / 14))
            for i in range(n):
                y0, y1 = low + (-7.4 - low) * i / n, low + (-7.4 - low) * (i + 1) / n
                for h in (1, -1):
                    M.bar(at(h * 4.8, -plane, y0 + .5), at(h * 4.8, plane, y1), .5, .5, K.OPEN)
                    M.bar(at(h * 4.8, plane, y0 + .5), at(h * 4.8, -plane, y1), .5, .5, K.OPEN)
                    M.bar(at(h * 4.8, -plane, y1), at(h * 4.8, plane, y1), .6, .6, K.OPEN)

    def arch(p, q):
        """Two ribs of lattice under the road, tied across, with posts up to the deck."""
        n = 14
        s = np.linspace(p, q, n + 1)
        u = np.linspace(-1, 1, n + 1)
        crown, spring = -9.0, -36.0
        lowest = S._bed(b, (p + q) / 2) - float(b.deck((p + q) / 2))
        spring = max(spring, lowest + 3)
        y = spring + (crown - spring) * (1 - u ** 2)
        for e in (1, -1):
            c, d = b.at(s, e * (plane - 1.2)), b.deck(s)
            A = np.column_stack([c[:, 0], d + y, c[:, 1]])
            B = A + np.array([0, 1.0, 0]) * (3.8 + 1.4 * np.abs(u))[:, None]
            for i in range(n):
                for P in (A, B):
                    M.bar(P[i], P[i + 1], .95, 1.0, K.LACED)
                M.bar(A[i], B[i], .5, .5, K.LACED)
                M.bar(*((A[i], B[i + 1]) if i % 2 else (B[i], A[i + 1])), .5, .5, K.LACED)
                if y[i] < crown - 3:
                    M.bar(B[i], (B[i][0], d[i] - 7.4, B[i][2]), .7, .7, K.LACED)
        for i in range(n):
            for h in (0, 3.8):
                l, r = b.at(s[i], -plane + 1.2), b.at(s[i], plane - 1.2)
                l1, r1 = b.at(s[i + 1], -plane + 1.2), b.at(s[i + 1], plane - 1.2)
                y0, y1 = float(b.deck(s[i])) + y[i] + h, float(b.deck(s[i + 1])) + y[i + 1] + h
                M.bar((l[0], y0, l[1]), (r[0], y0, r[1]), .45, .45, K.OPEN)
                M.bar((l[0], y0, l[1]), (r1[0], y1, r1[1]), .4, .4, K.OPEN)
                M.bar((r[0], y0, r[1]), (l1[0], y1, l1[1]), .4, .4, K.OPEN)
        for e in (1, -1):
            stiffen(M, b, p, q, e * (plane - 1.2), -7.4, -.4, 7.6, .5)

    pylon(a - 5)
    pylon(z + 5)
    viaduct(0.5, a - 11)
    if b.length - z > 125:
        arch(z + 12, z + 109)
        pylon(z + 116)
        viaduct(z + 122, b.length - .5)
    else:
        viaduct(z + 11, b.length - .5)


def _brooklyn_deck(M, b, ends, panel, more):
    """Four trusses that stand over the roads, cross beams above the cars, and a boarded walk raised between the middle two."""
    from . import spans as S
    out, mid = b.more["planes"][0], b.more["planes"][1]
    lift = more["prom"]
    L = b.length
    towers, round_ = S._main(b, .22, 1300)[:2], 13.0  # at each tower the walk parts and goes round the middle shaft
    open_ = [(.5, towers[0] - round_), (towers[0] + round_, towers[1] - round_), (towers[1] + round_, L - .5)]
    for e in (1, -1):
        stiffen(M, b, .5, L - .5, e * out, -1.5, lift + .3, panel, .27, "x", chord=(.42, .36), sort=K.OPEN, waist=1.7)
        for a, z in open_:
            stiffen(M, b, a, z, e * mid, -1.5, lift + .75, panel, .30, "x", chord=(.62, .34), sort=K.OPEN, waist=1.7)
        for t in towers:
            stiffen(M, b, t - round_, t + round_, e * mid, -1.5, lift - .32, panel, .30, "x", chord=(.62, .34), sort=K.OPEN, waist=1.7)
    n = max(2, 2 * round((L - 1) / panel / 2))
    s = np.linspace(.5, L - .5, n + 1)
    for i, q in enumerate(s):
        y = float(b.deck(q))
        l, r = b.at(q, -out - .3), b.at(q, out + .3)
        if i % 2 == 0:
            M.bar((l[0], y - .95, l[1]), (r[0], y - .95, r[1]), .3, 1.1, K.ROLLED)
            M.bar((b.at(q, -mid)[0], y + lift - .25, b.at(q, -mid)[1]), (b.at(q, mid)[0], y + lift - .25, b.at(q, mid)[1]), .16, .3, K.ROLLED)
        if i % 2 == 0 and min(abs(q - t) for t in towers) > round_ + .8:  # over the cars; none where the walk is out there, nearly level, on top of either truss, some with a knee at each end
            for e in (1, -1):
                a, c = b.at(q, e * mid), b.at(q, e * out)
                M.bar((a[0], y + lift + .60, a[1]), (c[0], y + lift + .22, c[1]), .28, .32, K.ROLLED)  # slim: from the walk the road shows between them
                for v, h, dv in ((mid, lift - 1.0, 1.5), (out, lift - 1.2, -1.4)):
                    p, t = b.at(q, e * v), b.at(q, e * (v + dv))
                    f = (abs(v + dv) - mid) / (out - mid)
                    if i % 4 == 0:
                        M.bar((p[0], y + h, p[1]), (t[0], y + lift + .60 - .38 * f - .1, t[1]), .16, .2, K.BOX)
    q = S._stations(b)
    S.lie(M, b, q, lambda k: -b.wide(k), lambda k: b.wide(k), -.3, LEVEL, up=False)
    for v0, v1, _ in S.both(b, -.05, .3):
        S.beam(M, b, q, v0, v1, -.6, .16, ACCENT)
    if b.road:  # riveted plates from the edge of the road out to the rail
        for v0, v1 in ((lambda k: np.minimum(b.road[1], b.wide(k) - .2), lambda k: b.wide(k)), (lambda k: -b.wide(k), lambda k: np.maximum(b.road[0], -b.wide(k) + .2))):
            S.beam(M, b, q, v0, v1, -.32, .155, ACCENT)
    # the walk
    w = mid - .35
    S.beam(M, b, q, -w, w, lift - .14, lift - .07, TIMBER)
    n = round((L - .4) / .2)
    k = np.linspace(.2, L - .2, n)
    l, r, y = b.at(k, -w), b.at(k, w), b.deck(k) + lift - .035

    def lean(q):
        """Upright from the deck: boards laid level where it climbs would each be a step."""
        q0, q1 = max(q - .5, 0.0), min(q + .5, L)
        g, d = float(b.deck(q1) - b.deck(q0)) / (q1 - q0), Place(b, q).d
        return (-g * d[0], 1.0, -g * d[1])

    for i in range(n):  # boards laid across
        M.bar((l[i][0], y[i], l[i][1]), (r[i][0], y[i], r[i][1]), .195, .07, K.PLANK, TIMBER, up=lean(k[i]))
    for e in (1, -1):
        for a, z in open_:
            S.panel(M, b, np.unique(np.r_[a, q[(q > a) & (q < z)], z]), e * (w + .02), lift, lift + 1.15, K.RAIL, size=.13)
        S.panel(M, b, q, lambda k: e * (b.wide(k) - .1), .15, 1.1, K.FENCE)
    wide = 6.3
    for t in towers:
        for e in (1, -1):
            for k in np.arange(t - round_, t + round_, 2.0):  # what they are nailed to: it throws their shadow too
                block(M, Place(b, k), 0, min(2.0, t + round_ - k), *sorted((e * w, e * wide)), lift - .14, lift - .07, TIMBER, foot=True)
            for k in np.arange(t - round_, t + round_, .2):
                at = Place(b, k)
                M.bar(at(0, e * (w + .02), lift - .035), at(0, e * wide, lift - .035), .195, .07, K.PLANK, TIMBER, up=lean(k))
            for k in np.arange(t - round_, t + round_ + .1, 2 * round_ / 10):
                at = Place(b, k)
                M.bar(at(0, e * mid, lift - .25), at(0, e * wide, lift - .25), .16, .3, K.ROLLED)
            for v in (wide, w + 1.8):
                S.beam(M, b, np.linspace(t - round_, t + round_, 8), *sorted((e * v - .08, e * v + .08)), lift - .4, lift - .08, ACCENT)
            ring = [Place(b, t - round_)(0, e * w, lift + .6), Place(b, t - round_)(0, e * wide, lift + .6), Place(b, t + round_)(0, e * wide, lift + .6), Place(b, t + round_)(0, e * w, lift + .6)]
            for p, r in zip(ring, ring[1:]):
                M.bar(p, r, .05, 1.15, K.RAIL, size=.13)
    for m in [m for m in M.members if m[8] == K.ROPE]:  # iron collars where the ropes go through the boards
        p, d = np.array(m[:3]), np.array(m[4:7]) - np.array(m[:3])
        for t in towers:
            at = Place(b, t)
            x, z = (p - at(0, 0, 0))[[0, 2]] @ at.d, d[[0, 2]] @ at.d
            u = (at.y + lift - p[1]) / d[1] if abs(d[1]) > 1e-3 else -1
            if 0 < u < 1 and abs(x + u * z) < round_:
                q, k = p + d * u, d / np.linalg.norm(d) * .05
                if w < abs((q - at(0, 0, 0))[[0, 2]] @ at.n) < wide:
                    slot = Place(b, t).aside(x + u * z, float((q - at(0, 0, 0))[[0, 2]] @ at.n))
                    slot.y = float(b.deck(t + x + u * z)) + lift  # the boards climb with the deck
                    with wearing(M, ACCENT=(K.METAL, "#5b544b", 0)):  # an iron plate let into the boards
                        block(M, slot, -.13, .13, -.09, .09, -.03, .006, ACCENT)
                    with wearing(M, ACCENT=(K.METAL, "#0f0e0c", 0)):
                        block(M, slot, -.075, .075, -.042, .042, -.03, .008, ACCENT)
    # lamps in pairs on the cables' side
    for k in np.arange(ends[0] + 15, ends[1], 38.0):
        at = Place(b, k)
        if min(abs(k - t) for t in towers) < round_ + 2:
            continue
        for e in (1, -1):
            p, y = at.aside(0, e * (w - .05)).spot, at.y + lift
            o.lathe(M, p, [(.17, y), (.17, y + .5), (.12, y + .62), (.075, y + .8), (.06, y + 2.9), (.12, y + 3.0), (.12, y + 3.08), (.05, y + 3.14), (.05, y + 3.3)], 10, ACCENT)
            q = lambda a, h: (p[0] + at.n[0] * a, y + h, p[1] + at.n[1] * a)
            # an open frame in the shape of a U under a flared square hat with a flue on it, and in it a glass in a cage of wire (measured on photos)
            bow = [(.31 * math.sin(s), 3.52 - .24 * math.cos(s)) for s in np.linspace(0, math.pi / 2, 5)] + [(.31, 4.22)]
            for a in (-1, 1):
                for (a0, h0), (a1, h1) in zip(bow, bow[1:]):
                    M.bar(q(a * a0, h0), q(a * a1, h1), .05, .035, sort=K.BAR)
            turn = math.pi / 4 + math.atan2(at.d[1], at.d[0])
            root = math.sqrt(2)  # (a lathe of four sides is measured to its corners)
            o.lathe(M, p, [(0, y + 4.20), (.45 * root, y + 4.20), (.46 * root, y + 4.23), (.37 * root, y + 4.31), (.31 * root, y + 4.42), (.28 * root, y + 4.52), (.075 * root, y + 4.525), (.075 * root, y + 4.86), (.095 * root, y + 4.87), (.095 * root, y + 4.90), (.05 * root, y + 4.93), (0, y + 4.93)], 4, ACCENT, start=turn)
            M.bar((p[0], y + 3.93, p[1]), (p[0], y + 4.21, p[1]), .06, sort=K.ROD)
            for i in range(4):
                c, n = ((math.cos(turn + (i + j) * math.pi / 2) * .19, math.sin(turn + (i + j) * math.pi / 2) * .19) for j in (0, 1))
                M.bar((p[0] + c[0], y + 3.54, p[1] + c[1]), (p[0] + c[0], y + 4.08, p[1] + c[1]), .014, sort=K.ROD)
                for h in (3.54, 4.08):
                    M.bar((p[0] + c[0], y + h, p[1] + c[1]), (p[0] + n[0], y + h, p[1] + n[1]), .014, sort=K.ROD)
            with wearing(M, GLASS=(K.METAL, "#d8d4c6", 0)):
                o.lathe(M, p, [(0, y + 3.56), (.07, y + 3.565), (.10, y + 3.60), (.105, y + 3.93), (0, y + 3.94)], 12, GLASS)


# ------------------------------------------------------------------------------------------------ Tower Bridge

BLUE, NAVY, WHITE = "#4a96b4", "#2d5278", "#d9dedd"
TURQUOISE = "#5a8c98"  # the castings beside the arch over the river, dulled by weather


def _painted(M, colour):
    return wearing(M, ACCENT=(K.PLATE, colour, 0))


def pierced(M, P, face, plate, z, back, kind=TRIM):
    """A plate of stone with openings cut right through it: its front at `z`, and the sides of every opening back to `back`, so that light and shade in
    it are real. `plate`: an outline with holes, (across, up); P(across, up, out) is where that lies."""
    X = np.asarray(P(1, 0, 0), float) - np.asarray(P(0, 0, 0), float)
    for poly in shapely.get_parts(plate):
        if poly.geom_type != "Polygon" or poly.area < 1e-4:
            continue
        poly = shapely.geometry.polygon.orient(poly, 1.0)
        for t in triangles(poly):
            quad(M, [P(x, y, z) for x, y in t], face, kind)
        for ring in (poly.exterior, *poly.interiors):
            c = np.asarray(ring.coords)
            for (x0, y0), (x1, y1) in zip(c, c[1:]):
                quad(M, [P(x0, y0, z), P(x1, y1, z), P(x1, y1, back), P(x0, y0, back)], tuple(X * (y1 - y0) + np.array([0, x0 - x1, 0])), kind)


def cusped(c, half, y0, y1):
    """The opening of a Gothic light: straight sides from y0, and a head of three leaves that reaches y1."""
    y = y1 - half * 1.18
    disc = lambda x, h, r_: shapely.Point(c + x * half, y + h * half).buffer(r_ * half, quad_segs=4)
    return shapely.union_all([shapely.box(c - half, y0, c + half, y), disc(-.44, 0, .56), disc(.44, 0, .56), disc(0, .58, .60)])


def foils(c, y, r_, n=4, turn=0.0, segs=4):
    """An opening of n round leaves within a circle."""
    leaf = r_ * (.50 if n > 3 else .53)
    return shapely.union_all([shapely.Point(c + (r_ - leaf) * math.cos(t), y + (r_ - leaf) * math.sin(t)).buffer(leaf, quad_segs=segs) for t in turn + np.arange(n) * 2 * math.pi / n] + [shapely.Point(c, y).buffer(r_ * .3, quad_segs=2)])


def _leaves(M, c, rings, n=4, sides=24, turn=0.0, kind=TRIM, fine=0):
    """Carved leaves round a stem: rings of (radius, height, how deep the hollows between n leaves go there), lit by their true slopes.
    `fine` is for what stands within reach: so many rings between two, and each leaf in three lobes about a rib, none quite like the next."""
    R, H, D = np.array(rings, float).T
    if fine:
        t = np.concatenate([[0], np.cumsum(np.hypot(np.diff(R), np.diff(H)) + 1e-4)])
        R, H, D = (PchipInterpolator(t, q)(np.concatenate([np.linspace(p, q_, fine, endpoint=False) for p, q_ in zip(t, t[1:])] + [t[-1:]])) for q in (R, H, D))
    a = turn + np.linspace(0, 2 * math.pi, sides + 1)
    f = 1 - D[:, None] * (1 - np.abs(np.cos((a - turn) * n / 2)) ** .7)
    if fine:
        leaf = (a - turn) * n / (2 * math.pi)
        off, which = leaf - np.round(leaf), np.round(leaf).astype(int) % n
        own = np.array([math.sin(k * 2.4 + 40 * (c[0] + c[1])) for k in range(n)])[which]  # how this leaf differs
        f = f * (1 + D[:, None] * (.17 * np.cos(off * 6 * math.pi) * (1 - 1.2 * np.abs(off)) + .16 * np.exp(-(off / .045) ** 2) + .12 * own * np.cos(off * math.pi) ** 2))
    P = np.stack([c[0] + R[:, None] * f * np.cos(a), np.repeat(H[:, None], sides + 1, 1), c[1] + R[:, None] * f * np.sin(a)], -1)
    round_ = np.concatenate([P[:, -2:-1], P, P[:, 1:2]], 1)
    N = np.cross(np.gradient(P, axis=0), round_[:, 2:] - round_[:, :-2])
    size = np.linalg.norm(N, axis=-1, keepdims=True)
    N = np.where(size > 1e-9, N / np.maximum(size, 1e-9), [0, 1.0, 0])
    if (N[..., 0] * np.cos(a) + N[..., 2] * np.sin(a)).mean() < 0:
        N = -N
    o.sheet(M, P, N, kind)


def _cross(M, c, y, h, way, kind=TRIM):
    """The cross on a spire, as it is on photographs: a ring, a stout stem with four short arms of leaves low on it, a cap of two rings, and a pin."""
    o.lathe(M, c, [(.075 * h, y - .02 * h), (.15 * h, y + .01 * h), (.155 * h, y + .05 * h), (.09 * h, y + .09 * h)], 16, kind)
    o.lathe(M, c, [(.085 * h, y + .05 * h), (.080 * h, y + .82 * h)], 8, kind)
    for u in (np.array(way), np.array([-way[1], way[0]])):
        M.box(c, tuple(u), (.17 * h, .065 * h), y + .33 * h, y + .46 * h, kind)
        for e in (1, -1):
            q = np.array(c) + u * e * .19 * h
            _leaves(M, tuple(q), [(0, y + .27 * h, 0), (.075 * h, y + .30 * h, .35), (.10 * h, y + .345 * h, .45), (.055 * h, y + .395 * h, .1), (.10 * h, y + .445 * h, .45), (.075 * h, y + .49 * h, .35), (0, y + .52 * h, 0)], 4, 16)
    o.lathe(M, c, [(.08 * h, y + .79 * h), (.125 * h, y + .82 * h), (.125 * h, y + .855 * h), (.085 * h, y + .875 * h), (.095 * h, y + .90 * h), (.05 * h, y + .97 * h), (0, y + h)], 12, kind)
    M.bar((c[0], y + .97 * h, c[1]), (c[0], y + 1.13 * h, c[1]), .02, sort=K.ROD, kind=kind)


def _bloom(M, c, y, h, sides=24, fine=0):
    """What stands on a carved gable: a stem, a ring, a whorl of leaves that curl out and over, and a bud."""
    _leaves(M, c, [(.10 * h, y, 0), (.075 * h, y + .16 * h, 0), (.13 * h, y + .19 * h, 0), (.13 * h, y + .22 * h, 0), (.08 * h, y + .26 * h, 0), (.12 * h, y + .34 * h, .2), (.27 * h, y + .46 * h, .55),
                   (.31 * h, y + .52 * h, .60), (.27 * h, y + .565 * h, .60), (.13 * h, y + .55 * h, .3), (.10 * h, y + .62 * h, .1), (.16 * h, y + .72 * h, .35), (.17 * h, y + .79 * h, .4), (.09 * h, y + .92 * h, .3), (0, y + h, 0)], 4, sides, fine=fine)


def _crocket(M, c, y, h, out, sides=16, fine=0, kind=TRIM):
    """A leaf that climbs a gable: it leaves the slope on a stalk and rolls over into a bud."""
    q = (c[0] + out[0] * h * .22, c[1] + out[1] * h * .22)
    _leaves(M, q, [(.10 * h, y - .25 * h, 0), (.16 * h, y, .1), (.36 * h, y + .28 * h, .5), (.42 * h, y + .46 * h, .55), (.36 * h, y + .60 * h, .5), (.18 * h, y + .62 * h, .3), (.20 * h, y + .74 * h, .3), (0, y + .95 * h, 0)], 4, sides, math.atan2(out[1], out[0]), kind, fine=fine)


def _union_flag(M, at, y, w=2.7):
    """The Union flag on its pole."""
    M.bar(at(0, 0, y), at(0, 0, y + 7.6), .17, sort=K.ROD, kind=TRIM)
    X, h, base = np.linspace(0, w, 9), w / 2, y + 7.3 - w / 2
    wave = lambda a: .16 * math.sin(a * 2.4) * min(1, a)
    hang = lambda a: -.10 * a
    red, white, blue = ((K.METAL, c, 0) for c in ("#8e2430", "#d8d4cc", "#27305a"))

    def lay(poly, wear, off):
        for a0, a1 in zip(X, X[1:]):
            for part in shapely.get_parts(poly.intersection(shapely.box(a0, 0, a1, h))):
                if part.geom_type != "Polygon" or part.area < 1e-5:
                    continue
                with wearing(M, TRIM=wear):
                    for sg in (1, -1):
                        for t in triangles(shapely.geometry.polygon.orient(part, 1.0)):
                            quad(M, [at(a, wave(a) + sg * off, base + k + hang(a)) for a, k in t], (at.n[0] * sg, 0, at.n[1] * sg), TRIM)
    field = shapely.box(0, 0, w, h)
    slant = shapely.MultiLineString([[(0, 0), (w, h)], [(0, h), (w, 0)]])
    plus = shapely.MultiLineString([[(w / 2, 0), (w / 2, h)], [(0, h / 2), (w, h / 2)]])
    lay(field, blue, .006)
    lay(slant.buffer(h * .10, cap_style="square").intersection(field), white, .009)
    lay(slant.buffer(h * .035, cap_style="square").intersection(field), red, .012)
    lay(plus.buffer(h * .167, cap_style="flat").intersection(field), white, .015)
    lay(plus.buffer(h * .10, cap_style="flat").intersection(field), red, .018)


def _flags(M, at, floor, y, seed):
    """Flagstones: rows across, each stone its own length and shade, with open joints."""
    rng = np.random.default_rng(seed)
    a0, v0, a1, v1 = floor.bounds
    a = a0
    while a < a1:
        deep, v = float(rng.choice([.61, .76, .91])), v0 - rng.uniform(0, 1)
        while v < v1:
            long = rng.uniform(.7, 1.35)
            for part in shapely.get_parts(shapely.box(a + .005, v + .005, a + deep - .005, v + long - .005).intersection(floor)):
                if part.geom_type == "Polygon" and part.area > .01:
                    with wearing(M, LEVEL=(K.STONE, _shade("#8b8678", rng.uniform(.86, 1.10)), WHOLE)):
                        for t in triangles(shapely.geometry.polygon.orient(part, 1.0)):
                            quad(M, [at(*q, y) for q in t], (0, 1, 0), LEVEL)
            v += long
        a += deep


def _niche(M, a, d, u, y0, y1, w):
    """A niche for a statue under a canopy, as they stand between the windows: corbel, shafts, a cusped head, a steep gable with leaves and a finial."""
    n = o.out(d)
    P = lambda x, y, z: (a[0] + d[0] * (u + x) + n[0] * z, y, a[1] + d[1] * (u + x) + n[1] * z)
    face, h = (n[0], 0, n[1]), w / 2
    box = lambda x0, x1, h0, h1, z: pierced(M, P, face, shapely.box(x0, h0, x1, h1), z, 0)
    peak = y1 + w * .95
    for k, (z0, z1) in enumerate(((-.95, -.70), (-.70, -.42), (-.42, -.16))):  # stones that step out below
        box(-h * (.3 + .3 * k), h * (.3 + .3 * k), y0 + z0, y0 + z1, .14 + .13 * k)
    box(-h - .06, h + .06, y0 - .16, y0, .52)
    with wearing(M, TRIM=(K.STONE, "#5d564c", WHOLE)):
        quad(M, [P(-h, y0, .03), P(h, y0, .03), P(h, y1, .03), P(-h, y1, .03)], face, TRIM)
    pierced(M, P, face, shapely.box(-h, y0, h, y1).difference(cusped(0, h * .66, y0 - .1, y1 - .10)), .36, .03)
    pierced(M, P, face, shapely.Polygon([(-h - .08, y1), (h + .08, y1), (0, peak)]).difference(foils(0, y1 + w * .30, w * .17, 3, math.pi / 2)), .44, .12)
    for e in (1, -1):
        c = P(e * h, 0, .34)[::2]
        o.lathe(M, c, [(.07, y0), (.07, y1 + .05), (.12, y1 + .12), (.09, y1 + .2), (.09, y1 + .55), (0, y1 + 1.15)], 8, TRIM)
        for k in (.3, .62):
            o.lathe(M, P(e * (h + .1) * (1 - k), 0, .40)[::2], [(.02, y1 + (peak - y1) * k), (.09, y1 + (peak - y1) * k + .09), (0, y1 + (peak - y1) * k + .22)], 6, TRIM)
    _bloom(M, P(0, 0, .3)[::2], peak - .08, .80, 16)


def _great_window(M, a, d, u, w, y0, y1, many, rows, arch=False, sunk=0.0, crown=False):
    """Gothic lights in a deep frame of pale stone: mullions, a pointed head to every light on every storey of it, leaded glass set back.
    `arch`: one great window under a round head, its mullions running up into it. `sunk`: how far the glass lies back in the wall, which
    must be left open there (`_opening`). `crown`: a carved finial on its hood."""
    n = o.out(d)
    P = lambda x, y, z: (a[0] + d[0] * (u + x) + n[0] * z, y, a[1] + d[1] * (u + x) + n[1] * z)
    face = (n[0], 0, n[1])

    def slab(x0, x1, h0, h1, z, back=0.0):
        quad(M, [P(x0, h0, z), P(x1, h0, z), P(x1, h1, z), P(x0, h1, z)], face, TRIM)
        for (p, q, m) in (((x0, h0), (x0, h1), (-d[0], 0, -d[1])), ((x1, h0), (x1, h1), (d[0], 0, d[1])), ((x0, h1), (x1, h1), (0, 1, 0)), ((x0, h0), (x1, h0), (0, -1, 0))):
            quad(M, [P(*p, back), P(*q, back), P(*q, z), P(*p, z)], m, TRIM)

    h, t, lw = w / 2, min(.17, w / many * .22), w / many
    g = -sunk
    spring = y1 - h * .82 if arch else y1
    head = lambda x: spring + math.sqrt(max(1 - (x / h) ** 2, 0)) * (y1 - spring) if arch else y1
    if arch:
        X = -h * np.cos(np.linspace(0, math.pi, 17))
        for x0, x1 in zip(X, X[1:]):
            quad(M, [P(x0, y0, g + .03), P(x1, y0, g + .03), P(x1, head(x1), g + .03), P(x0, head(x0), g + .03)], face, GLASS)
            c = lambda x, k: (x * (1 + k / h), spring + (head(x) - spring) * (1 + k / max(y1 - spring, .1)))  # a ring outside it
            m = np.array([(x0 + x1) / 2 / h, 1.0 - abs(x0 + x1) / 2 / h + .05])
            over, below = (d[0] * m[0], m[1], d[1] * m[0]), (-d[0] * m[0], -m[1], -d[1] * m[0])
            if sunk:
                quad(M, [P(*c(x0, 0), g), P(*c(x1, 0), g), P(*c(x1, 0), .16), P(*c(x0, 0), .16)], below, TRIM)
            for k0, k1, z in ((0, .30, .16), (.30, .44, .30), (.44, .66, .50)):
                quad(M, [P(*c(x0, k0), z), P(*c(x1, k0), z), P(*c(x1, k1), z), P(*c(x0, k1), z)], face, TRIM)
                quad(M, [P(*c(x0, k1), 0), P(*c(x1, k1), 0), P(*c(x1, k1), z), P(*c(x0, k1), z)], over, TRIM)
                quad(M, [P(*c(x0, k0), 0), P(*c(x1, k0), 0), P(*c(x1, k0), z), P(*c(x0, k0), z)], below, TRIM)
    else:
        quad(M, [P(-h, y0, g + .03), P(h, y0, g + .03), P(h, y1, g + .03), P(-h, y1, g + .03)], face, GLASS)
        if sunk:
            quad(M, [P(-h, y1, g), P(h, y1, g), P(h, y1, .16), P(-h, y1, .16)], (0, -1, 0), TRIM)
        slab(-h - .34, h + .34, y1, y1 + .26, .20)
        slab(-h - .62, h + .62, y1 + .26, y1 + .46, .42)  # the hood, turned down a little at its ends
        for e in (-1, 1):
            slab(*sorted((e * (h + .42), e * (h + .62))), y1 - .35, y1 + .26, .34)
    if sunk:
        for e in (-1, 1):
            quad(M, [P(e * h, y0, g), P(e * h, spring, g), P(e * h, spring, .16), P(e * h, y0, .16)], (-d[0] * e, 0, -d[1] * e), TRIM)
        quad(M, [P(-h, y0, g), P(h, y0, g), P(h, y0 - .12, .5), P(-h, y0 - .12, .5)], (n[0] * .3, 1, n[1] * .3), TRIM)
    k = max(2, round((spring - y0) / .46))  # its sides in blocks, long and short by turns, bonded into the wall
    for i in range(k):
        q0, q1 = y0 - .1 + (spring - y0 + .1) * i / k, y0 - .1 + (spring - y0 + .1) * (i + 1) / k
        for e in (-1, 1):
            slab(*sorted((e * h, e * (h + (.52 if i % 2 and i < k - 1 else .32)))), q0, q1, .16 if i % 2 else .15)
    slab(-h - .5, h + .5, y0 - .42, y0 - .1, .5)
    if crown:
        quad(M, [P(-.42, y1 + .46, .3), P(.42, y1 + .46, .3), P(.05, y1 + 1.35, .3), P(-.05, y1 + 1.35, .3)], face, TRIM)
        for e in (-1, 1):
            quad(M, [P(e * .42, y1 + .46, 0), P(e * .42, y1 + .46, .3), P(e * .05, y1 + 1.35, .3), P(e * .05, y1 + 1.35, 0)], (d[0] * e, .5, d[1] * e), TRIM)
        _bloom(M, P(0, 0, .16)[::2], y1 + 1.3, 1.15, 16)
    for i in range(1, many):
        x = -h + lw * i
        slab(x - t / 2, x + t / 2, y0, spring if arch else y1, g + .20, g)
    storey = (spring - y0) / rows
    for j in range(rows):
        top = y0 + storey * (j + 1)
        if j < rows - 1 or arch:
            slab(-h, h, top - t / 2, top + t / 2, g + .16, g)
        half = lw / 2 - t / 2
        up = min(half * 1.25, storey * .45)
        if j == rows - 1:  # heads of three leaves at the very top, cut out of one plate; the storeys under it are plain
            y_ = top - t / 2 - .05 - up
            plate = shapely.box(-h, y_, h, top + (t / 2 if arch else 0))
            pierced(M, P, face, plate.difference(shapely.union_all([cusped(-h + lw * (i + .5), half, y_ - 1, top - t * .45) for i in range(many)])), g + .15, g + .03)
    if arch:  # and under the round head they run on, the middle ones higher, with a wheel of leaves between them at the top
        lunette = shapely.Polygon([(h * math.cos(q), spring + (y1 - spring) * math.sin(q)) for q in np.linspace(0, math.pi, 25)])
        rise, half = y1 - spring, lw / 2 - t * .42
        cut = [cusped(-h + lw * (i + .5), half, spring + t * .5, spring + rise * (.70 if 0 < i < many - 1 else .46)) for i in range(many)]
        cut += [foils(0, spring + rise * .84, rise * .115), *(foils(e * h * .56, spring + rise * .62, rise * .13, 3, math.pi / 2) for e in (1, -1))]
        pierced(M, P, face, lunette.difference(shapely.union_all(cut).intersection(lunette.buffer(-t * .45))), g + .17, g + .03)


def _opening(u, w, y0, y1, arch=False):
    """The hole a window needs in its wall."""
    if not arch:
        return shapely.box(u - w / 2, y0, u + w / 2, y1)
    h = w / 2
    a = np.linspace(0, math.pi, 17)
    return shapely.Polygon([(u - h, y0), (u + h, y0), *((u + h * math.cos(t), y1 - h * .82 * (1 - math.sin(t))) for t in a)]).buffer(0)


HANGER = .125  # metres across, of the rods that Tower Bridge's side spans hang by
RUSTY = 1.0  # the size of steel nobody has painted for years: it rusts at its edges, joints and rivets
WHOLE = 5.1  # the size of a face that is one stone by itself: no courses are drawn on it


def _shade(colour: str, k: float) -> str:
    """A colour a little lighter or darker."""
    return "#" + "".join(f"{int(np.clip(round(int(colour[i:i + 2], 16) * k), 0, 255)):02x}" for i in (1, 3, 5))


ORDERS = ((0.0, .31, .10), (.315, .655, .25), (.66, 1.045, .40))  # of the great arches: from where to where, off the opening's edge, and how far out
ARRIS = .006  # how far the edge of a dressed stone is taken off: two of them make the groove of a joint, about a centimetre wide
SHRINE = 2.84  # the outer two run on down behind the shrines at the arch's feet (metres over the road), flat there, since a shrine is hollow


def _moulded_arch(M, at, f, l, rim, foot=-1.4):
    """Three orders of dressed stones round an arch on face f of a tower, each standing out past the one within it, every stone a face of its
    own with a joint between, and a hood over them that is as wide all the way round."""
    P = np.asarray(rim, float)
    t = np.gradient(P, axis=0)
    out = np.column_stack([t[:, 1], -t[:, 0]]) / np.hypot(t[:, 0], t[:, 1])[:, None]
    front, rng = (at.d[0] * f, 0, at.d[1] * f), np.random.default_rng(7)
    half, spring = P[0][0], P[0][1]

    def stone(A, N, wide, z, start=0.0, soot=1.0, splay=ARRIS):
        """One of them, along the points A of the opening's edge, reaching from `start` to `wide` away from it along N, its edges a little
        rounded, so that a joint is a fine groove, filled to its foot, and never a gap; the edge towards the opening is cut back by `splay`.
        It bends with the edge, so that it lies close to the stones of the next order."""
        A, N = np.asarray(A, float), np.asarray(N, float)
        inner, outer = A + N * start, A + N * wide
        ends = np.zeros((len(A), 1))
        ends[0], ends[-1] = ARRIS, -ARRIS
        way = (A[-1] - A[0]) / max(np.hypot(*(A[-1] - A[0])), 1e-6)
        low, high = inner + N * splay + ends * way, outer - N * ARRIS + ends * way
        side = lambda w: ((at.n[0] * w[0] + front[0] * .5, w[1], at.n[1] * w[0] + front[2] * .5), (at.n[0] * w[0], w[1], at.n[1] * w[0]))

        def edge(q0, q1, p0, p1, b0, b1, w):
            slope, wall = side(w)
            quad(M, [at(f * (l + z), *p0), at(f * (l + z), *p1), at(f * (l + b1), *q1), at(f * (l + b0), *q0)], slope, TRIM)
            quad(M, [at(f * (l + b0), *q0), at(f * (l + b1), *q1), at(f * (l - .05), *q1), at(f * (l - .05), *q0)], wall, TRIM)
        with wearing(M, TRIM=(K.STONE, _shade("#b1a897", soot * rng.uniform(.93, 1.05)), WHOLE)):
            for g in range(len(A) - 1):
                w = (N[g] + N[g + 1]) / 2
                quad(M, [at(f * (l + z), *q) for q in (low[g], low[g + 1], high[g + 1], high[g])], front, TRIM)
                edge(inner[g], inner[g + 1], low[g], low[g + 1], z - splay, z - splay, -w)
                edge(outer[g], outer[g + 1], high[g], high[g + 1], z - ARRIS, z - ARRIS, w)
            for g, w in ((0, -way), (-1, way)):
                edge(inner[g], outer[g], low[g], high[g], z - splay, z - ARRIS, w)

    with wearing(M, TRIM=(K.STONE, "#4a443b", WHOLE)):  # the mortar they lie in, and the shade in the hollows
        for i in range(len(P) - 1):
            quad(M, [at(f * (l + .085), *q) for q in (P[i], P[i + 1], P[i + 1] + out[i + 1] * 1.045, P[i] + out[i] * 1.045)], front, TRIM)
        for e in (1, -1):
            quad(M, [at(f * (l + .085), e * v, h) for v, h in ((half, foot), (half + .74, foot), (half + .74, spring), (half, spring))], front, TRIM)
    k = 2
    for i in range(0, len(P) - 1, k):
        j = min(i + k, len(P) - 1)
        for (k0, k1, z), turn in zip(ORDERS, (0, 1, 0)):  # the joints of one order lie over the middles of the next
            a_, b_ = max(i - turn, 0), min(j - turn, len(P) - 1) if j < len(P) - 1 else j
            if a_ == b_:
                continue
            A, N = P[a_:b_ + 1], out[a_:b_ + 1]
            look = dict(start=k0, soot=1.04 - .16 * (z < .3) - .10 * (z < .2))  # the farther in, the less rain ever washes them
            deep = lambda h: z if h > SHRINE or not k0 else ORDERS[0][2]
            lies = [(A, N)]
            if k0 and A[:, 1].min() < SHRINE < A[:, 1].max():  # one stone, in two pieces behind the shrine's roof
                g = int(np.flatnonzero((A[:-1, 1] - SHRINE) * (A[1:, 1] - SHRINE) <= 0)[0])
                u = (SHRINE - A[g, 1]) / (A[g + 1, 1] - A[g, 1])
                cut = [np.insert(v, g + 1, v[g] + (v[g + 1] - v[g]) * u, axis=0) for v in (A, N)]
                lies = [tuple(v[:g + 2] for v in cut), tuple(v[g + 1:] for v in cut)]
            for a, n in lies:
                h = a[:, 1].mean()
                stone(a, n, k1, deep(h), splay=.05 if k0 and h > SHRINE else ARRIS, **look)
    y = np.linspace(foot, spring, max(1, round((spring - foot) / .66)) + 1)
    for e in (1, -1):
        for i in range(len(y) - 1):
            for k0, k1, _ in ORDERS:
                stone([(e * half, y[i]), (e * half, y[i + 1])], [(e, 0.0)] * 2, k1, ORDERS[0][2], start=k0, soot=.94)
    # the hood: down to the roofs of the shrines and no farther, since it would stand in their niches
    over = np.flatnonzero(P[:, 1] > SHRINE + .04)
    i, j = over[0], over[-1]
    ends = [P[p] + (P[q] - P[p]) * (SHRINE + .04 - P[p, 1]) / (P[q, 1] - P[p, 1]) for p, q in ((i - 1, i), (j + 1, j))] if i else [P[0], P[-1]]
    H, O = np.vstack([ends[0], P[i:j + 1], ends[1]]), np.vstack([out[i], out[i:j + 1], out[j]])
    with wearing(M, TRIM=(K.STONE, "#b9b09f", WHOLE)):
        for (k0, z0), (k1, z1) in zip([(1.04, .30), (1.10, .50), (1.24, .54), (1.32, .30)], [(1.10, .50), (1.24, .54), (1.32, .30), (1.32, 0)]):
            for i in range(len(H) - 1):
                m, up = (O[i] + O[i + 1]) / 2, (z0 - z1)
                w = m * up + 1e-9
                quad(M, [at(f * (l + z0), *(H[i] + O[i] * k0)), at(f * (l + z0), *(H[i + 1] + O[i + 1] * k0)), at(f * (l + z1), *(H[i + 1] + O[i + 1] * k1)), at(f * (l + z1), *(H[i] + O[i] * k1))],
                     (at.n[0] * w[0] + front[0] * .1, w[1], at.n[1] * w[0] + front[2] * .1), TRIM)


def _sheet(M, P, N, across, kind):
    """A bent sheet, rows and columns of corners with the way each looks; `across` tells the page how far along the wall each lies."""
    n, m = P.shape[:2]
    o = len(M.P)
    M.wound.append((o, n * m))
    M.P += [tuple(q) for q in P.reshape(-1, 3).tolist()]
    M.N += [tuple(q) for q in N.reshape(-1, 3).tolist()]
    M.U += [(float(q), 0.0) for q in across.ravel()]
    M.K += [kind] * (n * m)
    M.R += [0] * (n * m)
    M.dress(kind, n * m)
    flip = float(np.dot(np.cross(P[0, 1] - P[0, 0], P[1, 0] - P[0, 0]), N[0, 0])) < 0
    for i in range(n - 1):
        for j in range(m - 1):
            a, b, c, d = o + i * m + j, o + i * m + j + 1, o + (i + 1) * m + j + 1, o + (i + 1) * m + j
            # (cut the shorter way over, or a knob has a groove across it)
            pair = ((a, b, c), (a, c, d)) if (i + j) % 2 else ((a, b, d), (b, c, d))
            M.T += [t[::-1] for t in pair] if flip else list(pair)


def _girt(M, at, rings, heights, kind, closed=True, inward=False):
    """The wall round an outline that bends: `rings`, corner for corner, one for each of `heights`. It is lit as round as it is, and its courses run on along it: with a
    flat to each pair of corners every flat had stones of its own, and where it is wet one flashed in a low sun and the next did not."""
    R = np.asarray(rings, float)
    if closed:
        R = np.concatenate([R[:, -1:], R, R[:, :2]], 1)
    P = np.array([[at(a, v, y) for a, v in ring] for ring, y in zip(R, heights)])
    along = np.gradient(P, axis=1)
    if closed:
        P, along, R = P[:, 1:-1], along[:, 1:-1], R[:, 1:-1]
    up = np.gradient(P, axis=0)
    N = np.cross(along, up)
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    middle = P[..., [0, 2]] - np.asarray(at.c)
    N *= np.sign((N[..., [0, 2]] * middle).sum()) * (-1 if inward else 1)
    _sheet(M, P, N, np.broadcast_to(np.r_[0, np.hypot(*np.diff(R[0], axis=0).T).cumsum()], P.shape[:2]), kind)


def _wound(M, P, N, across, kind=TRIM):
    """A curved surface of dressed stone, whose grain runs on round it: `across` is how far over it each row or column of its corners lies."""
    M.wound.append((len(M.P), P.size // 3))
    o.sheet(M, P, N, kind, np.stack([np.broadcast_to(across, P.shape[:2]), P[..., 1]], -1))


def _shrine(M, at, f, l, v):
    """A slender gabled house of carved stone at the foot of an arch: a niche between two shafts, its jambs stepped, a canopy with a leaf on
    its peak. It hides neither the arch stones beside it nor, over it, the rough wall."""
    x = lambda z: f * (l + z)
    rng = np.random.default_rng(3)
    of = lambda k=1.0: wearing(M, TRIM=(K.STONE, _shade("#aaa294", k * rng.uniform(.96, 1.03)), WHOLE))  # each part one stone, all of one quarry
    front = lambda pts, z, kind=TRIM: quad(M, [at(x(z), v + q, h) for q, h in pts], (at.d[0] * f, 0, at.d[1] * f), kind)

    def part(z0, z1, v0, v1, h0, h1, k=1.0, **more):
        with of(k):
            block(M, at, *sorted((x(z0), x(z1))), v + v0, v + v1, h0, h1, TRIM, **more)
    for h0, h1 in ((-1.4, -.62), (-.62, -.02), (-.02, .56)):
        part(-.1, .74, -.55, .55, h0 + .002, h1, top=False)
    part(-.1, .80, -.60, .60, .56, .64, foot=True)
    part(-.1, .77, -.575, .575, .64, .70)
    half, spring, head, tall = .27, 2.05, .42, 2.86  # its opening, up to where the arch begins and how much higher that goes, and the stone round it
    for h0, h1 in ((.70, 1.32), (1.32, 1.92), (1.92, tall)):
        for e in (1, -1):
            part(-.1, .638, *sorted((e * .499, e * .52)), h0, h1, top=False)
    turn = np.linspace(-1, 1, 13)
    n = np.array([(at.d[0] * f - at.n[0] * q * .9, 0, at.d[1] * f - at.n[1] * q * .9) for q in turn])
    n /= np.linalg.norm(n, axis=1)[:, None]
    # a curve of stone behind, plain and in the shade of its own hollow, three stones high; what shows in its two joints is dark
    for h0, h1, z, colour in ((.70, 2.76, .118, "#2f2a24"), (.70, 1.383, .125, "#665f54"), (1.390, 2.072, .125, "#5f584d"), (2.079, 2.76, .125, "#625b50")):
        with wearing(M, TRIM=(K.STONE, colour, WHOLE)):
            P = np.array([[at(x(z + .13 * q * q), v + q * half, h) for q in turn] for h in (h0, h1)])
            _wound(M, P, np.stack([n, n]), turn * half * 1.2)
    # one moulding, from the foot of a jamb up to the point of the arch: the reveal, a hollow, a round shaft, a hollow, and the face
    R = (half * half + head * head) / (2 * half)
    shaft = [(.135 - .05 * math.cos(q), .485 + .05 * math.sin(q)) for q in np.linspace(-.5, math.pi + .3, 11)]
    runs = [[(0, .14), (0, .345)], [(0, .345), (.012, .36), (.022, .36)], [(.022, .36), (.028, .392), (.045, .42), (.074, .436)], [(.074, .436), shaft[0]], shaft, [shaft[-1], (.196, .50)],
            [(.196, .50), (.203, .555), (.214, .59), (.228, .604)], [(.228, .604), (.228, .64)]]

    def sweep(e, h0, h1, soot):
        """A stone of it, on one side: `h` counts metres up to the spring, and beyond it how far round the arch, 0 to 1."""
        with of(soot):
            far = 3.0 * e
            for run in runs:
                run = np.array(run)
                wide = far + np.concatenate([[0], np.cumsum(np.hypot(*np.diff(run, axis=0).T))])
                far = wide[-1]
                d = np.gradient(run, axis=0)
                n2 = np.column_stack([-d[:, 1], d[:, 0]]) / np.hypot(*d.T)[:, None]  # (away from the opening, out of the wall)
                P, N = [], []
                for (off, z), (a, b) in zip(run, n2):
                    if h0 < spring:
                        way = [((half + off, h), (1.0, 0.0)) for h in (h0, h1)]
                    else:  # round the same middle, however far out: each line of it meets its fellow over the middle of the arch
                        full = math.acos((R - half) / (R + off))
                        way = [((half - R + (R + off) * math.cos(q), spring + (R + off) * math.sin(q)), (math.cos(q), math.sin(q))) for q in full * np.linspace(h0 - spring, h1 - spring, 7)]
                    P.append([at(x(z), v + e * q, h) for (q, h), _ in way])
                    N.append([(at.n[0] * e * a * c + at.d[0] * f * b, a * s, at.n[1] * e * a * c + at.d[1] * f * b) for _, (c, s) in way])
                P, N = np.array(P), np.array(N)
                if np.cross(P[1, 0] - P[0, 0], P[0, 1] - P[0, 0]) @ N[0, 0] < 0:
                    P, N, wide = P[::-1], N[::-1], wide[::-1]
                _wound(M, P, N, wide[:, None])
    for e in (1, -1):
        for h0, h1 in ((.70, 1.32), (1.32, 1.92), (1.92, spring), (spring, spring + .5), (spring + .5, spring + 1)):
            sweep(e, h0, h1, .97)
        c = at.aside(x(.485), v + e * (half + .135)).spot  # the shaft has its own foot and head, and goes on over it into the arch
        with of(1.04):
            o.lathe(M, c, [(.092, at.y + .70), (.092, at.y + .755), (.080, at.y + .765), (.088, at.y + .79), (.080, at.y + .815), (.062, at.y + .83), (.068, at.y + .85), (.050, at.y + .87)], 20, TRIM)
            o.lathe(M, c, [(.050, at.y + 1.80), (.064, at.y + 1.81), (.064, at.y + 1.835), (.052, at.y + 1.845), (.056, at.y + 1.90), (.070, at.y + 1.955), (.088, at.y + 1.985), (.080, at.y + 1.995), (.094, at.y + 2.01), (.094, at.y + 2.045), (.050, at.y + 2.055)], 20, TRIM)
            _leaves(M, c, [(.054, at.y + 1.86, 0), (.075, at.y + 1.93, .16), (.098, at.y + 1.975, .30), (.084, at.y + 1.99, .10)], 6, 36, fine=2)
    outer = [(half + .228, .70), (half + .228, spring)] + [(half - R + (R + .228) * math.cos(q), spring + (R + .228) * math.sin(q)) for q in math.acos((R - half) / (R + .228)) * np.linspace(0, 1, 13)]
    outer = shapely.Polygon(outer + [(-q, h) for q, h in outer[::-1]]).buffer(0)
    for h0, h1 in ((.70, 1.32), (1.32, 1.92), (1.92, tall)):  # the face, in the courses of its jambs
        with of(.99):
            pierced(M, lambda q, h, z: at(x(z), v + q, h), (at.d[0] * f, 0, at.d[1] * f), shapely.box(-.52, h0, .52, h1).difference(outer), .64, .60)
    part(-.1, .74, -.57, .57, 2.80, 2.90, foot=True)
    Q = lambda q, h, z: at(x(z), v + q, h)
    face = (at.d[0] * f, 0, at.d[1] * f)
    with wearing(M, TRIM=(K.STONE, "#575046", WHOLE)):  # the ground behind what is cut out of the gable and out of the foot
        front([(-.52, 2.89), (.52, 2.89), (0, 3.86)], .50)
        front([(-.52, -.02), (.52, -.02), (.52, .54), (-.52, .54)], .742)
    with of():
        pierced(M, Q, face, shapely.Polygon([(-.55, 2.885), (.55, 2.885), (0, 3.88)]).difference(foils(0, 3.22, .185, 3, math.pi / 2, 9)), .62, .50)
        ring = shapely.Point(0, 3.22).buffer(.235, quad_segs=16)
        pierced(M, Q, face, ring.difference(foils(0, 3.22, .185, 3, math.pi / 2, 9)), .645, .60)  # a raised moulding round the leaf
        pierced(M, Q, face, shapely.box(-.27, .70, .27, 2.52).difference(cusped(0, .235, .6, 2.42)), .34, .20)  # cusps hang in the head of the niche, and their moulding runs down to its foot
        for q in (-.27, .27):
            pierced(M, Q, face, shapely.box(q - .27, -.01, q + .27, .54).difference(foils(q, .265, .20, segs=9)), .79, .742)
    for e in (1, -1):  # its coping, a slab laid up each slope
        up, run = 3.98 - 2.88, .60
        side = (at.n[0] * e * up, run, at.n[1] * e * up)
        with of(1.03):
            A, B = (e * .60, 2.88), (0, 3.98)
            a_, b_ = (e * .52, 2.88), (0, 3.83)
            quad(M, [at(x(.72), v + A[0], A[1]), at(x(.72), v, B[1]), at(x(-.1), v, B[1]), at(x(-.1), v + A[0], A[1])], side, TRIM)
            quad(M, [at(x(.72), v + A[0], A[1]), at(x(.72), v, B[1]), at(x(.72), v, b_[1]), at(x(.72), v + a_[0], a_[1])], (at.d[0] * f, 0, at.d[1] * f), TRIM)
            quad(M, [at(x(.72), v + a_[0], a_[1]), at(x(.72), v, b_[1]), at(x(.60), v, b_[1]), at(x(.60), v + a_[0], a_[1])], (-side[0], -run, -side[2]), TRIM)
            for u in (.25, .5, .75):  # leaves climb it
                h = 2.88 + up * u
                _crocket(M, at.aside(x(.62), v + e * .60 * (1 - u)).spot, at.y + h - .02, .20, tuple(at.n * e), 48, 3)
    with of(1.03):
        _bloom(M, at.aside(x(.62), v).spot, at.y + 3.88, .80, 72, 4)


def _broached(M, c, r, y0, y1, turn):
    """The stretch of a round turret where the eight sides over it begin: under the middle of each a hollow is cut, pointed above and below, widest a third of its height from its top."""
    rows = np.linspace(0, 1, 13)
    g = .19 * np.where(rows < .66, rows / .66, (1 - rows) / .34) ** .85  # half its width, as an angle
    y = y0 + (y1 - y0) * rows
    deep = r - .36 * g / .19
    spot = lambda a, rad: np.stack([c[0] + np.cos(a) * rad, np.broadcast_to(y[:, None], a.shape), c[1] + np.sin(a) * rad], -1)
    for i in range(8):
        w = turn + (i + .5) * math.pi / 4
        a = w + g[:, None] + (math.pi / 4 - 2 * g[:, None]) * np.linspace(0, 1, 7)
        o.sheet(M, spot(a, r), np.stack([np.cos(a), 0 * a, np.sin(a)], -1), BLANK, np.stack([o.ROUND + (a - turn) * r, np.zeros_like(a)], -1))
        for e in (1, -1):  # its two sides, which meet at the bottom of it
            a = np.stack([np.full_like(g, w), w + e * g], 1)
            P = spot(a, np.stack([deep, np.full_like(g, r)], 1))
            n = np.array([-e * math.sin(w), 0, e * math.cos(w)]) * -.36 + np.array([math.cos(w), 0, math.sin(w)]) * (.19 * r)
            n /= np.linalg.norm(n)
            if e < 0:
                P, a = P[:, ::-1], a[:, ::-1]
            o.sheet(M, P, np.broadcast_to(n, P.shape), BLANK, np.stack([o.ROUND + (a - turn) * r, np.zeros_like(a)], -1))


def _over_the_river(M, at, f, l):
    """What the arch has only on the side where the road opens: a row of small stone arches under the first band, and at either end a great
    keeled casting painted turquoise. (Their place and size are off a photograph, their shape is simplified.)"""
    x = lambda z: f * (l + z)
    span = lambda z0, z1: sorted((x(z0), x(z1)))
    with wearing(M, TRIM=(K.STONE, "#c4bba9", WHOLE)):
        block(M, at, *span(-.05, .30), -5.55, 5.55, 11.02, 11.20, TRIM, foot=True)
        block(M, at, *span(-.05, .16), -5.55, 5.55, 9.98, 10.10, TRIM, foot=True)
        posts = np.linspace(-5.4, 5.4, 16)
        for v in posts:
            block(M, at, *span(-.05, .20), v - .09, v + .09, 10.10, 11.02, TRIM)
            block(M, at, *span(-.05, .28), v - .13, v + .13, 10.74, 10.88, TRIM, foot=True)
        for v in (posts[1:] + posts[:-1]) / 2:  # a boss in each
            M.bar(at(x(-.02), v, 10.46), at(x(.13), v, 10.46), .30, sort=K.ROD, kind=TRIM)
    rows = [(.42, .30, 8.05), (.60, .55, 8.35), (.80, .74, 8.60), (.74, .70, 8.72), (1.0, 1.0, 9.35), (1.0, 1.02, 10.25), (.80, .72, 10.72), (.96, .90, 10.80), (.96, .90, 11.0)]  # share of its width, how far out, height
    for e in (1, -1):
        c = e * 6.62
        keel = lambda k, out: [(x(-.05), c - .68 * k), (x(.45 * out), c - .62 * k), (x(out), c), (x(.45 * out), c + .62 * k), (x(-.05), c + .68 * k)]
        with _painted(M, TURQUOISE):
            for (k0, z0, h0), (k1, z1, h1) in zip(rows, rows[1:]):
                loft(M, at, keel(k0, z0), h0, keel(k1, z1), h1, ACCENT, top=ACCENT, foot=ACCENT)
            for v in (-.42, -.14, .14, .42):  # a cresting over it, a drop beneath
                M.bar(at(x(.28), c + v, 11.0), at(x(.28), c + v, 11.32), .15, sort=K.ROD)
            M.bar(at(x(.18), c, 8.10), at(x(.18), c, 7.78), .24, sort=K.ROD)


def _london_tower(M, b, s, W, river=0):
    """Granite below and Portland stone above, turrets at the corners, a steep slate roof with a gold crown."""
    at = Place(b, s)
    y = at.y
    l, w = 5.35, W + .55
    rough, pale, upper, smooth = (K.ROCK, "#8c867b", .40), (K.STONE, "#d0cabb", .55), (K.ROCK, "#9a9387", .40), (K.STONE, "#8d877c", .60)
    # storeys as measured on two photographs (one from the river, one from the bank), in metres over the road: twin bands with smooth stone between them
    bands = (11.6, 13.6, 20.7, 22.5)
    split, seat, top = 28.4, 30.0, 37.8
    flat = lambda a, v: [(a, -v), (a, v), (-a, v), (-a, -v)]
    c = np.array(at.spot)
    d, n = at.d, at.n
    arch = o.arc(13.2, -1.0, 8.6, 2, 34)
    rim = arch[2:]  # from the right springing over to the left one
    head = shapely.Polygon([(-6.6, -1.5), (6.6, -1.5), *[(v, h) for v, h in arch[2:]]]).buffer(0)
    sunk = .46

    def windows(road):
        """Middle, width, foot, head, lights, storeys, round-headed or not, of every window on a face."""
        wide = w if road else l
        big, side = (4.6, wide * .60) if road else (3.7, wide * .60)
        rows = [(x, 1.25, 33.9, 36.8, 2, 2, False) for x in ((-2.85, -.95, .95, 2.85) if road else (-1.75, 0, 1.75))]
        if not road:  # to the river three by three, each by itself, and a tall group at the foot
            rows += [(0, 1.7, 4.2, 9.6, 2, 2, False), *((e * 2.15, 1.15, h0, h1, 2, k, False) for e in (-1, 1) for h0, h1, k in ((4.3, 7.7, 2), (8.6, 10.1, 1)))]
            return rows + [(x, 1.35, h0, h1 + (.5 if not x and h0 < 15 else 0), 2, 2, False) for x in (-2.2, 0, 2.2) for h0, h1 in ((14.1, 17.2), (23.0, 25.8))]
        rows += [(0, big, 14.1, 17.4, 4, 2, False), (0, 4.0, 23.0, 27.3, 4, 2, True)]
        for e in (-1, 1):
            rows += [(e * side, 1.15, h0, h1, 2, 2, False) for h0, h1 in ((14.3, 17.0), (23.2, 25.8))]
        return rows
    faces = [(1, 1, l, w), (1, -1, l, w), (0, 1, w, l), (0, -1, w, l)]
    belt, soot = (K.STONE, "#989082", .62), (K.STONE, "#625b51", WHOLE)
    with wearing(M, BLANK=rough, TRIM=pale):
        for road, away, half, wide in faces:
            q = (lambda x, z, h: at(away * z, x, h)) if road else (lambda x, z, h: at(x, away * z, h))
            out = (d if road else n) * away
            holes = shapely.union_all([_opening(x, ww, h0, h1, round_) for x, ww, h0, h1, _, _, round_ in windows(road)])
            if road:
                holes = holes.union(head).union(shapely.union_all([shapely.box(e * 7.42 - .27, .70, e * 7.42 + .27, 2.76) for e in (1, -1)]))  # (and where the shrines have their niche)
            else:
                _door(M, lambda x, h, z: q(x, half + z, h), (out[0], 0, out[1]))
                holes = holes.union(shapely.Polygon(pointed(0, DOOR[0], -1.5, *DOOR[1:])))
            for y0, y1, skin in ((-1.4, bands[0], rough), (*bands[:2], belt), (*bands[1:3], rough), (*bands[2:], belt), (bands[3], split, rough), (split, seat, belt), (seat, top, upper)):  # rough storeys, smooth belts between them, paler above
                with wearing(M, BLANK=skin):
                    for part in shapely.get_parts(shapely.box(-wide, y0, wide, y1).difference(holes)):
                        for t in triangles(shapely.geometry.polygon.orient(part, 1.0)):
                            quad(M, [q(v, half, h) for v, h in t], (out[0], 0, out[1]), BLANK)
        for t in triangles(shapely.box(-l, -w, l, w)):
            quad(M, [at(a, v, top) for a, v in t], (0, 1, 0), LEVEL)
        for f in (1, -1):
            _moulded_arch(M, at, f, l, rim)
            for e in (1, -1):
                _shrine(M, at, f, l, e * 7.42)
            if f == river:
                _over_the_river(M, at, f, l)
        with wearing(M, TRIM=(K.STONE, "#a59c8d", .66)):
            for p0, p1 in zip([(6.6, -1.4), *rim], [*rim, (-6.6, -1.4)]):
                m = -np.array([p0[0] + p1[0], p0[1] + p1[1] - 4]) / 2
                quad(M, [at(-l - .1, *p0), at(-l - .1, *p1), at(l + .1, *p1), at(l + .1, *p0)], (n[0] * m[0], m[1], n[1] * m[0]), TRIM)
        with _painted(M, "#33566f"):  # steel ribs carry the vault
            for a in np.linspace(-l + .9, l - .9, 5):
                inner = [(v * .965, 2 + (h - 2) * .955) for v, h in rim]
                for p0, p1 in zip([(6.6 * .965, -.7), *inner], [*inner, (-6.6 * .965, -.7)]):
                    M.bar(at(a, *p0), at(a, *p1), .34, .42, K.BOX, up=(at.d[0], 0, at.d[1]))
                for e in (1, -1):  # each stands on a cast shoe, on a block of granite
                    v = sorted((e * 6.62, e * 5.98))
                    block(M, at, a - .42, a + .42, *v, -1.0, .62, TRIM)
                    block(M, at, a - .30, a + .30, v[0] + .06, v[1] - .06, .62, .92, ACCENT, shrink=.05)
        for h0, h1, far in (*((h - .24, h + .16, .24) for h in (*bands, seat)), (split - .32, split + .22, .34), (top - .50, top + .15, .46)):
            with wearing(M, TRIM=belt):  # of the wall's own stone, and black below, where no rain ever washes it
                ledge(M, at, flat(l, w), h0, h1, far)
            with wearing(M, TRIM=soot):
                ledge(M, at, flat(l, w), h0 - .16, h0 + .08, far * .42)
        # windows on all four sides, storey by storey
        for road, away, half, wide in faces:
            out = (d if road else n) * away
            run = np.array([out[1], -out[0]])  # left to right from outside
            a = tuple(c + out * half - run * wide)
            run = tuple(run)
            m = wide
            for x, ww, h0, h1, many, storeys, round_ in windows(road):
                _great_window(M, a, run, m + x, ww, y + h0, y + h1, many, storeys, arch=round_, sunk=sunk, crown=h0 < 24 and (abs(x) > 3.1 if road else not x and h0 < 15))
            for e in (-1, 1) if road else ():
                _niche(M, a, run, m + e * (2.92 + w * .60 - 1.2) / 2, y + 14.3, y + 16.1, .84)
            p = lambda x, z: (a[0] + run[0] * x + out[0] * z, a[1] + run[1] * x + out[1] * z)
            if not road:  # a row of little corbelled arches under the belt
                for e in np.linspace(-3.5, 3.5, 11):
                    for z0, z1, deep in ((27.0, 27.4, .16), (27.4, 27.75, .30)):
                        M.ledge(p(m + e - .13, 0), p(m + e + .13, 0), y + z0, y + z1, deep, kind=TRIM)
                M.ledge(p(m - 3.75, 0), p(m + 3.75, 0), y + 27.75, y + 28.1, .36, kind=TRIM)
            for h0, ww in ((13.9, 6.4), (23.0, 4.0), (33.9, 3.4)) if road else ((33.9, 3.0),):  # balconies on corbels, their fronts pierced; the lowest is only a frieze between two bands
                frieze = h0 < 20
                front = .16 if frieze else 1.0
                if not frieze:
                    M.ledge(p(m - ww / 2 - .7, 0), p(m + ww / 2 + .7, 0), y + h0 - 1.35, y + h0 - 1.05, 1.0, kind=TRIM)
                for z0, z1, deep in () if frieze else ((-1.05, -.93, .24), (-.12, .06, .26)):
                    M.ledge(p(m - ww / 2 - .7, .80), p(m + ww / 2 + .7, .80), y + h0 + z0, y + h0 + z1, deep, kind=TRIM)
                P3 = lambda x, z, h: (p(x, z)[0], y + h, p(x, z)[1])
                Q3 = lambda x, h, z: (p(m + x, z)[0], h, p(m + x, z)[1])
                b0, b1, far = y + h0 - (1.65 if frieze else .95), y + h0 - (.81 if frieze else .11), ww / 2 + .7
                k = max(3, round(2 * far / .84))
                bay = 2 * far / k
                holes = []
                for c_ in -far + bay * (np.arange(k) + .5):  # four leaves in a lozenge, and a hole in each corner
                    holes.append(foils(c_, (b0 + b1) / 2, .235))
                    for sx in (1, -1):
                        for sy in (1, -1):
                            holes.append(shapely.Polygon([(c_ + sx * bay * .43, (b0 + b1) / 2 + sy * .36), (c_ + sx * bay * .15, (b0 + b1) / 2 + sy * .36), (c_ + sx * bay * .43, (b0 + b1) / 2 + sy * .10)]))
                with wearing(M, TRIM=(K.STONE, "#6f685c", WHOLE)):
                    for z, sg in ((front - .10, 1), (front - .12, -1)):
                        quad(M, [Q3(-far, b0, z), Q3(far, b0, z), Q3(far, b1, z), Q3(-far, b1, z)], (out[0] * sg, 0, out[1] * sg), TRIM)
                with wearing(M, TRIM=(K.STONE, pale[1], WHOLE)):
                    pierced(M, Q3, (out[0], 0, out[1]), shapely.box(-far, b0, far, b1).difference(shapely.union_all(holes)), front, front - .10)
                if frieze:
                    continue
                for e in (-1, 1):
                    M.bar(P3(m + e * (ww / 2 + .63), 0, h0 - .53), P3(m + e * (ww / 2 + .63), .92, h0 - .53), .14, .84, K.PIERCED, kind=TRIM, size=1)
                for e in np.linspace(-ww / 2 - .35, ww / 2 + .35, max(3, round(ww / 1.05))):
                    for z0, z1, deep in ((-1.75, -1.35, .86), (-2.1, -1.75, .56), (-2.4, -2.1, .28)):
                        M.ledge(p(m + e - .15, 0), p(m + e + .15, 0), y + h0 + z0, y + h0 + z1, deep, kind=TRIM)
            # the gable over the middle, with its windows, breaks through the parapet: straight cheeks between two square piers, then steep
            g = 2.9 if road else 2.3
            eaves, peak = top + 5.6, top + 9.1
            back = (lambda h: (half - .7) - (half - .7 - (1.25 if road else 2.5)) * (h - top) / 15.7)  # how far out the roof behind it lies at a height
            with wearing(M, BLANK=pale):
                f0 = half + .12
                q = (lambda x, z, h: at(away * z, x, h)) if road else (lambda x, z, h: at(x, away * z, h))
                quad(M, [q(-g, f0, top - .5), q(g, f0, top - .5), q(g, f0, eaves), q(0, f0, peak), q(-g, f0, eaves)], (out[0], 0, out[1]), BLANK)
                quad(M, [q(-g, f0 - .5, top - .5), q(g, f0 - .5, top - .5), q(g, f0 - .5, eaves), q(0, f0 - .5, peak), q(-g, f0 - .5, eaves)], (-out[0], 0, -out[1]), BLANK)
                for e in (1, -1):
                    w1 = (n if road else d) * e
                    quad(M, [q(e * g, f0, top - .5), q(e * g, back(top) - .1, top - .5), q(e * g, back(eaves) - .1, eaves), q(e * g, f0, eaves)], (w1[0], 0, w1[1]), BLANK)
                    quad(M, [q(e * (g + .15), f0 + .15, eaves - .2), q(0, f0 + .15, peak + .25), q(0, f0 - .6, peak + .25), q(e * (g + .15), f0 - .6, eaves - .2)], (w1[0], 1, w1[1]), TRIM)
                    quad(M, [q(e * (g + .15), f0 + .15, eaves - .2), q(0, f0 + .15, peak + .25), q(0, f0 + .15, peak - .08), q(e * (g - .10), f0 + .15, eaves - .2)], (out[0], 0, out[1]), TRIM)
                    quad(M, [q(e * g, f0 - .5, eaves), q(0, f0 - .5, peak), q(0, back(peak) - .1, peak), q(e * g, back(eaves) - .1, eaves)], (w1[0], 1, w1[1]), PITCHED)
            a1 = tuple(c + out * (half + .12) - np.array(run) * wide)
            G = lambda x, h, z=.10: at(0, 0, h) + np.array([out[0] * (f0 + z) + run[0] * x, 0, out[1] * (f0 + z) + run[1] * x])
            lights = ((-g * .42, g * .55, 2), (g * .42, g * .55, 2)) if road else ((0, 2.0, 3),)
            for x, ww, many in lights:
                _great_window(M, a1, run, m + x, ww, y + top + 2.0, y + top + 4.7, many, 2)
                bow = [(u, top + 5.05 + 1.35 * (.62 * math.sin((1 - abs(u)) * math.pi / 2) + .38 * (1 - abs(u)) ** 4)) for u in np.linspace(-1, 1, 15)]  # a hood in a double curve, with a leaf on its point
                if not road:  # to the river one round arch over the window, filled with a fan
                    bow = [(math.cos(x_), top + 4.95 + 1.62 * math.sin(x_)) for x_ in np.linspace(math.pi, 0, 17)]
                for (u0, h0), (u1, h1) in zip(bow, bow[1:]):
                    M.bar(G(x + u0 * (ww / 2 + .30), h0), G(x + u1 * (ww / 2 + .30), h1), .20, .13, K.BOX, kind=TRIM)
                _bloom(M, tuple(G(x, 0, .12)[[0, 2]]), y + top + (6.3 if road else 6.55), 1.05, 24)
                far = ww / 2 + .30
                field = shapely.Polygon([(x + u * far, h) for u, h in bow])
                with wearing(M, TRIM=(K.STONE, "#7d7669", WHOLE)):
                    for q in triangles(shapely.geometry.polygon.orient(field, 1.0)):
                        quad(M, [G(*c_, .015) for c_ in q], (out[0], 0, out[1]), TRIM)
                if road:
                    cut_out = [foils(x, top + 5.66, .36), *(foils(x + e * far * .52, top + 5.36, .24, 3, math.pi / 2) for e in (1, -1))]
                else:  # seven petals about a boss
                    way_ = lambda t_, k_: (x + math.cos(t_) * k_ * far, top + 4.95 + math.sin(t_) * k_ * 1.62)
                    cut_out = [shapely.LineString([way_(t_, .34), way_(t_, .66)]).buffer(.03).union(shapely.Polygon([way_(t_ - .05, .32), way_(t_ + .05, .32), way_(t_ + .155, .74), way_(t_ - .155, .74)])).union(shapely.Point(way_(t_, .74)).buffer(.17, quad_segs=4)) for t_ in (np.arange(7) + .5) * math.pi / 7]
                pierced(M, G, (out[0], 0, out[1]), field.difference(shapely.union_all(cut_out)), .09, .015)  # tracery under it
                for u in (-.55, .55) if road else ():
                    _crocket(M, tuple(G(x + u * (ww / 2 + .30), 0, .12)[[0, 2]]), y + top + 5.95, .30, tuple(np.array(run) * np.sign(u)), 12)
            if road:  # a slim shaft between the two, with its own leaf
                M.bar(G(0, top + 1.2, .08), G(0, top + 6.9, .08), .17, .17, K.BOX, kind=TRIM)
                _bloom(M, tuple(G(0, 0, .12)[[0, 2]]), y + top + 6.85, 1.15, 24)
            for u in np.linspace(-1, 1, 6 if road else 4):  # blank panels under the windows
                with wearing(M, TRIM=(K.STONE, "#948b7c", WHOLE)):
                    x = u * (g - .62)
                    quad(M, [G(x - .24, top + .55, .012), G(x + .24, top + .55, .012), G(x + .24, top + 1.35, .012), G(x, top + 1.6, .012), G(x - .24, top + 1.35, .012)], (out[0], 0, out[1]), TRIM)
            M.bar(G(0, peak + .2, -.1), G(0, peak + .75, -.1), .22, .22, K.BOX, kind=TRIM)
            for e in (-1, 1):  # square piers either side, cut off flat under a cap
                k = c + out * (half + .05) + np.array(run) * e * (g + .22)
                M.box(tuple(k), run, (.32, .32), y + top - .1, y + top + 7.2, TRIM)
                M.box(tuple(k), run, (.42, .42), y + top + 7.2, y + top + 7.42, TRIM, under=True)
                M.box(tuple(k), run, (.37, .37), y + top + 5.5, y + top + 5.66, TRIM, under=True)
        o.battlements(M, [tuple(at(p, q, 0)[[0, 2]]) for p, q in (flat(l, w) if np.dot(o.out(np.subtract(at(l, w, 0)[[0, 2]], at(l, -w, 0)[[0, 2]])), d) > 0 else flat(l, w)[::-1])], y + top, 1.9, .4, True, TRIM, 1.5)
        # turrets: brown below, pale above, a stone cone with a cross of leaves on it
        for f in (-1, 1):
            for e in (-1, 1):
                t = at.aside(f * l, e * w)
                r = 1.72
                p = t.spot
                turn = math.pi / 8 + math.atan2(d[1], d[0])
                with wearing(M, BLANK=smooth):  # round, and smooth, to where the pale stone begins
                    o.lathe(M, p, [(r * 1.15, y - 1.4), (r * 1.15, y + .42), (r * 1.04, y + .60), (r * 1.04, y + split - 4.1)], 48, BLANK, start=turn)
                    _broached(M, p, r * 1.04, y + split - 4.1, y + split - 1.3, turn)
                    o.lathe(M, p, [(r * 1.04, y + split - 1.3), (r * 1.04, y + split)], 48, BLANK, start=turn)
                with wearing(M, BLANK=pale):
                    o.lathe(M, p, [(r, y + split), (r, y + top + 5.1)], 8, BLANK, start=turn)
                for h in (*bands, split, seat, top):
                    with wearing(M, TRIM=belt if h < 35 else pale):
                        lip = r + (.36 if h > 35 else .22)
                        o.lathe(M, p, [(r, y + h - .42), (lip, y + h - .10), (lip, y + h + .10), (r, y + h + .30)], 48 if h < split else 8, TRIM, start=turn)
                    with wearing(M, TRIM=soot):
                        o.lathe(M, p, [(r, y + h - .62), (r * 1.05, y + h - .48), (r * 1.05, y + h - .34)], 48 if h < split else 8, TRIM, start=turn)
                for i in range(8):  # blind lights carved in each side over the cornice: two with leafy heads, and a square panel under each
                    w0 = turn + (i + .5) * math.pi / 4
                    way, along = np.array([math.cos(w0), math.sin(w0)]), np.array([-math.sin(w0), math.cos(w0)])
                    P4 = lambda x, h, z: (p[0] + way[0] * (r * math.cos(math.pi / 8) + z) + along[0] * x, y + top + h, p[1] + way[1] * (r * math.cos(math.pi / 8) + z) + along[1] * x)
                    face = (way[0], 0, way[1])
                    side = r * math.sin(math.pi / 8) - .03
                    holes = shapely.union_all([cusped(x, .20, 1.75, 4.05) for x in (-.27, .27)] + [shapely.box(x - .20, .85, x + .20, 1.45) for x in (-.27, .27)])
                    with wearing(M, TRIM=(K.STONE, "#a69e8f", WHOLE)):
                        quad(M, [P4(-.5, .8, .012), P4(.5, .8, .012), P4(.5, 4.1, .012), P4(-.5, 4.1, .012)], face, TRIM)
                    with wearing(M, TRIM=pale):
                        pierced(M, P4, face, shapely.box(-side, .45, side, 4.45).difference(holes), .09, .012)
                up = y + top + 5.1
                o.lathe(M, p, [(r, up - .5), (r * 1.10, up - .15), (r * 1.13, up + .22), (r * 1.02, up + .4)], 8, TRIM, start=turn)
                for i in range(24):  # a ring of small carved blocks on the lip
                    w0 = turn + math.pi / 24 + i * math.pi / 12
                    way = (math.cos(w0), math.sin(w0))
                    reach = r * 1.08 * math.cos(math.pi / 8) / math.cos((w0 - turn) % (math.pi / 4) - math.pi / 8)
                    M.box((p[0] + way[0] * reach, p[1] + way[1] * reach), way, (.12, .10), up + .16, up + .46, TRIM)
                foot_, tall = r * 1.02, 6.5
                rad = lambda h: foot_ + (.15 - foot_) * h / tall
                with wearing(M, TRIM=(K.STONE, "#8f887a", WHOLE)):  # the cone: eleven courses, each out over the next, and a roll up every edge
                    rows = np.linspace(0, tall, 12)
                    for h0, h1 in zip(rows, rows[1:]):
                        o.lathe(M, p, [(rad(h0) - .01, up + .4 + h0 - .015), (rad(h0) + .045, up + .4 + h0), (rad(h0) + .045, up + .4 + h0 + .05), (rad(h1), up + .4 + h1)], 8, TRIM, start=turn)
                    for i in range(8):
                        way = (math.cos(turn + i * math.pi / 4), math.sin(turn + i * math.pi / 4))
                        M.bar((p[0] + way[0] * (rad(0) + .03), up + .4, p[1] + way[1] * (rad(0) + .03)), (p[0] + way[0] * rad(tall), up + .4 + tall, p[1] + way[1] * rad(tall)), .10, sort=K.ROD, kind=TRIM)
                _cross(M, p, up + 6.88, 2.2, tuple(d))
        # the roof: steep slate cut off short, a crest of lead, and the crown
        rl, rw, peak = l - .7, w - .7, 15.7
        with wearing(M, PITCHED=(K.SLATE, "#727a70", 0)):  # green Westmorland slate
            loft(M, at, flat(rl, rw), top + .1, flat(1.25, 2.5), top + peak, PITCHED)
        u = 1 - 1.15 / peak  # a row of round vents under the crest
        for f in (1, -1):
            for put, many, span in ((lambda x, z: at(f * (rl + (1.25 - rl) * u + z), x, top + peak * u + z * .25), 6, 2.2), (lambda x, z: at(x, f * (rw + (2.5 - rw) * u + z), top + peak * u + z * .4), 3, .95)):
                for x in np.linspace(-span, span, many):
                    for wide_, deep, wear in ((.46, .10, "#8d938a"), (.30, .13, "#14171a")):
                        with wearing(M, TRIM=(K.METAL, wear, 0)):
                            M.bar(put(x, -.3), put(x, deep), wide_, sort=K.ROD, kind=TRIM)
        with wearing(M, TRIM=(K.METAL, "#4a4e49", 0)):
            crest = [(0, .06), (.12, .13), (.24, .07), (.52, .09), (.70, .17), (.80, .33), (.88, .37), (.98, .37), (1.06, .31), (1.08, .1)]  # a bead, a hollow, and a round lip that hangs over
            for (h0, g0), (h1, g1) in zip(crest, crest[1:]):
                loft(M, at, flat(1.25 + g0, 2.5 + g0), top + peak + h0, flat(1.25 + g1, 2.5 + g1), top + peak + h1, TRIM, top=TRIM if h1 == crest[-1][0] else None)
        crown = y + top + peak + 1.06
        with wearing(M, ACCENT=(K.METAL, "#d6ae55", 0)):  # gold leaf keeps its colour. A low pierced wall, a post at each corner, and from each a crocketed rib with tracery under it up to the pole in the middle
            Q = lambda a_, v, h: at(a_, v, 0) * (1, 0, 1) + (0, crown + h, 0)
            for along_, away_, far in ((True, 1.3, 2.5), (False, 2.5, 1.3)):
                k = round(far / .42)
                fret = shapely.box(-far, 0, far, .52).difference(shapely.union_all([foils(x, .27, .15) for x in (np.arange(k * 2) + .5) * far / k - far]))
                for e in (1, -1):
                    P5 = (lambda x, h, z: Q(e * (away_ + z), x, h)) if along_ else (lambda x, h, z: Q(x, e * (away_ + z), h))
                    u = np.array(d if along_ else n) * e
                    pierced(M, P5, (u[0], 0, u[1]), fret, .06, -.02, ACCENT)
                    quad(M, [P5(-far, 0, -.02), P5(far, 0, -.02), P5(far, .52, -.02), P5(-far, .52, -.02)], (-u[0], 0, -u[1]), ACCENT)
                    for h in (.02, .52):
                        M.bar(P5(-far, h, .02), P5(far, h, .02), .13, .09, K.BAR)
            span = math.hypot(1.3, 2.5)
            rise = lambda x: .52 + 2.55 * (x / span) ** 1.12  # the back of a rib, x from its corner to the pole
            back_ = [(x, rise(x)) for x in np.linspace(0, span, 9)]
            slits = []
            for x0, x1 in zip((.26, .98, 1.84), (.90, 1.76, span - .06)):  # three openings, higher and higher, each with an arched head under the slope
                m_, half_ = (x0 + x1) / 2, (x1 - x0) / 2
                lid = rise(x0) - .10
                if lid - .62 > half_ * 1.2:
                    slits.append(cusped(m_, half_, .62, lid + .12))
                else:
                    slits.append(shapely.Polygon([(x0, .62), (x1, .62), (x1, rise(x1) - .12), (x0, max(rise(x0) - .12, .63))]))
            rib = shapely.Polygon([(0, .40), *back_, (span, .40)]).buffer(0).difference(shapely.union_all(slits))
            for fa in (1, -1):
                for fv in (1, -1):
                    P6 = lambda x, h, z: Q(fa * (1.3 * (1 - x / span)) + z * 2.5 / span, fv * (2.5 * (1 - x / span)) - fa * fv * z * 1.3 / span, h)
                    u = P6(0, 0, 1) - P6(0, 0, 0)
                    pierced(M, P6, tuple(u), rib, .045, -.045, ACCENT)
                    for tri in triangles(shapely.geometry.polygon.orient(rib, 1.0)):
                        quad(M, [P6(x, h, -.045) for x, h in tri], tuple(-u), ACCENT)
                    for (x0, h0), (x1, h1) in zip(back_, back_[1:]):
                        M.bar(P6(x0, h0, 0), P6(x1, h1, 0), .14, .08, K.BAR)
                    way = P6(0, 0, 0) - P6(1, 0, 0)
                    for x in np.linspace(.55, span - .22, 4):
                        _crocket(M, tuple(P6(x, 0, 0)[[0, 2]]), crown + rise(x) + .05, .34, (way[0], way[2]), 10, kind=ACCENT)
                    post = tuple(Q(fa * 1.3, fv * 2.5, 0)[[0, 2]])
                    o.lathe(M, post, [(.17, crown), (.17, crown + .60), (.11, crown + .68), (.10, crown + 1.35), (.19, crown + 1.42), (.19, crown + 1.50), (.10, crown + 1.58), (.09, crown + 1.98), (.21, crown + 2.06), (.21, crown + 2.14), (.12, crown + 2.22), (.10, crown + 2.34), (0, crown + 2.48)], 10, ACCENT)
            mid = at.spot
            o.lathe(M, mid, [(.17, crown), (.15, crown + 3.1), (.24, crown + 3.18), (.24, crown + 3.26), (.10, crown + 3.36), (.10, crown + 4.0), (.20, crown + 4.07), (.20, crown + 4.15), (.08, crown + 4.22), (.08, crown + 5.05), (.15, crown + 5.12), (.15, crown + 5.18), (0, crown + 5.40)], 10, ACCENT)
            for u in (d, n):
                M.box(mid, tuple(u), (.24, .07), crown + 4.50, crown + 4.66, ACCENT)
                for e in (1, -1):
                    q = np.array(mid) + np.array(u) * e * .26
                    o.lathe(M, tuple(q), [(0, crown + 4.42), (.10, crown + 4.47), (.055, crown + 4.58), (.10, crown + 4.69), (0, crown + 4.74)], 8, ACCENT)


DOOR = 1.22, 1.30, 1.75  # of the doors out onto a pier: half their breadth, where the arch springs (metres over the road) and how much higher it goes


def _door(M, P, face):
    """The pointed door at a tower's foot, on photographs from the river: a pale moulded case in two steps, two oak leaves behind it, tracery over them."""
    half, spring, rise = DOOR
    arch = lambda by: shapely.Polygon(pointed(0, half, -1.5, spring, rise)).buffer(by, join_style="mitre").intersection(shapely.box(-9, -1.4, 9, 9))
    for by, to, z, k in ((.30, .10, .16, 1.0), (.10, -.12, .02, .95)):
        with wearing(M, TRIM=(K.STONE, _shade("#c9c2b2", k), WHOLE)):
            pierced(M, P, face, arch(by).difference(arch(to)), z, -.46)
    with wearing(M, TRIM=(K.STONE, "#bdb5a5", WHOLE)):
        over = arch(-.10).intersection(shapely.box(-9, spring - .02, 9, 9))
        lights = [cusped(e * .52, .36, spring + .16, spring + .98) for e in (1, -1)] + [foils(0, spring + 1.18, .20)]
        pierced(M, P, face, over.difference(shapely.union_all(lights)), -.20, -.40)
    with wearing(M, TRIM=(K.PANE, "#20262a", 0)):
        for t in triangles(over):
            quad(M, [P(x, y, -.38) for x, y in t], face, TRIM)
    with wearing(M, TRIM=(K.WOOD, "#4a3a2b", WHOLE)):
        for x in np.arange(-half + .10, half - .11, .17):  # boards on end
            for t in triangles(shapely.box(x + .004, -1.4, min(x + .166, half - .08), spring)):
                quad(M, [P(u, y, -.34) for u, y in t], face, TRIM)
    with wearing(M, TRIM=(K.METAL, "#15130f", 0)):
        for h in (-.05, .85):  # hinges right across
            for e in (1, -1):
                pierced(M, P, face, shapely.box(*sorted((e * .10, e * 1.06)), h, h + .07) if e > 0 else shapely.box(-1.06, h, -.10, h + .07), -.32, -.35)
        for t in triangles(shapely.box(-.012, -1.4, .012, spring)):
            quad(M, [P(u, y, -.335) for u, y in t], face, TRIM)
        for t in triangles(shapely.box(-half, -1.4, half, spring)):
            quad(M, [P(u, y, -.36) for u, y in t], face, TRIM)


def _bank_gate(M, b, s, W):
    """The smaller gates on the banks that hold the chains' far ends."""
    at = Place(b, s)
    rough, pale = (K.ROCK, "#988d7d", .42), (K.STONE, "#c2bbab", .42)
    from .spans import _bed
    low = _bed(b, s) - at.y
    l, w, top = 4.2, W + 2.2, 13.6  # (its heights are measured against the great towers' on two photographs from the river, 04 and 06)
    flat = lambda a, v: [(a, -v), (a, v), (-a, v), (-a, -v)]
    head = shapely.Polygon([(v, h) for v, h in o.arc(2 * W - 3.4, -.9, 9.8, 2, 18)]).buffer(0)
    body = shapely.Polygon([(-w, low), (w, low), (w, top), (-w, top)]).difference(shapely.box(-head.bounds[2], -.9, head.bounds[2], 2).union(head))
    with wearing(M, BLANK=rough, TRIM=pale):
        for f in (1, -1):
            for t in triangles(shapely.geometry.polygon.orient(body, 1.0)):
                quad(M, [at(f * l, v, h) for v, h in t], (at.d[0] * f, 0, at.d[1] * f), BLANK)
            quad(M, [at(-l, f * w, low), at(l, f * w, low), at(l, f * w, top), at(-l, f * w, top)], (at.n[0] * f, 0, at.n[1] * f), BLANK)
        ring = np.asarray(head.exterior.coords)
        for p0, p1 in zip(ring, ring[1:]):
            if max(p0[1], p1[1]) > -.8:
                m = -np.array([(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 - 2])
                quad(M, [at(-l, *p0), at(-l, *p1), at(l, *p1), at(l, *p0)], (at.n[0] * m[0], m[1], at.n[1] * m[0]), TRIM)
                for f in (1, -1):
                    g0, g1 = [np.array([p[0] * 1.09, p[1] + (.8 if p[1] > 1 else 0)]) for p in (p0, p1)]
                    quad(M, [at(f * (l + .22), *p0), at(f * (l + .22), *p1), at(f * (l + .22), *g1), at(f * (l + .22), *g0)], (at.d[0] * f, 0, at.d[1] * f), TRIM)
        ledge(M, at, flat(l, w), top - .5, top + .1, .4)
        quad(M, [at(p, q, top) for p, q in flat(l, w)], (0, 1, 0), LEVEL)
        path = [tuple(at(p, q, 0)[[0, 2]]) for p, q in flat(l, w)]
        path = path if np.dot(o.out(np.subtract(path[1], path[0])), at.d) > 0 else path[::-1]
        o.battlements(M, path, at.y + top, 1.4, .45, True, TRIM, 1.7)
        ridge, long = at.y + 21.4, w - 4.6
        loft(M, at, flat(l - .9, w - 2.6), top, flat(.30, long), 21.4, PITCHED, top=PITCHED)
        pitch = lambda h: l - .9 - (l - 1.2) * (h - top) / (21.4 - top)  # how far from the middle the slope lies, at a height
        with wearing(M, ACCENT=(K.METAL, "#3a3f40", 0)):  # along the ridge a fret of cast iron, and at either end a finial with two globes
            M.bar(at(0, -long, 21.95), at(0, long, 21.95), .07, .07, K.BAR)
            for v in np.linspace(-long, long, 2 * round(long / .30) + 1):
                M.bar(at(0, v, 21.4), at(0, v, 22.12), .06, .06, K.BAR)
            for e in (1, -1):
                o.lathe(M, at.aside(0, e * long).spot, [(.20, ridge - .1), (.16, ridge + .5), (.07, ridge + .6), (.07, ridge + 1.3), (.24, ridge + 1.42), (.24, ridge + 1.6), (.07, ridge + 1.75), (.06, ridge + 2.3), (.17, ridge + 2.4), (.17, ridge + 2.55), (.04, ridge + 2.7), (0, ridge + 3.7)], 10, ACCENT)
        for f in (1, -1):
            face = (at.d[0] * f, 0, at.d[1] * f)
            P = lambda x, h, z: at(f * (l + z), x, h)
            # a gable of pale stone in the middle, before the roof: shields in its field, a coping up either side, and behind it a little roof back to the great one
            half, eave, peak = 2.35, 15.6, 19.0
            shape = shapely.Polygon([(-half, top - .2), (half, top - .2), (half, eave), (0, peak), (-half, eave)])
            pierced(M, P, face, shape.difference(shapely.union_all([foils(0, 17.0, .62, 4), *(cusped(x, .42, 14.2, 15.9) for x in (-1.25, 0, 1.25))])), .30, .12)
            pierced(M, P, face, shape, .14, -.35)
            for e in (1, -1):
                M.bar(P(e * (half + .10), eave - .05, .12), P(0, peak + .15, .12), .30, .62, K.HEWN, TRIM)
                block(M, at, *sorted((f * (l - .4), f * (l + .45))), *sorted((e * (half - .3), e * (half + .35))), top - .3, eave + .5, TRIM)
                loft(M, at, [(f * (l - .3), e * half), (f * (l - .3), 0), (f * pitch(eave), 0), (f * pitch(eave), e * half)], eave - .05, [(f * (l - .3), e * .02), (f * (l - .3), 0), (f * pitch(peak), 0), (f * pitch(peak), e * .02)], peak - .1, PITCHED)
            _cross(M, at.aside(f * (l + .1), 0).spot, at.y + peak + .1, 1.2, tuple(at.n))
            for e in (1, -1):
                v = e * (half + (w - 2.6 - half) * .52)
                back = pitch(17.4) - .1  # a dormer to either side of it, two dark lights under a hipped roof of its own
                block(M, at, *sorted((f * back, f * (pitch(15.2) + .55))), v - .95, v + .95, 15.0, 17.3, BLANK, foot=True)
                front = pitch(15.2) + .55
                D = lambda x, h, z: at(f * (front + z), v + x, h)
                pierced(M, D, face, shapely.box(-.95, 15.0, .95, 17.3).difference(shapely.union_all([cusped(q, .34, 15.35, 16.95) for q in (-.44, .44)])), .10, -.02)
                with wearing(M, TRIM=(K.PANE, "#1d2327", 0)):
                    quad(M, [D(-.85, 15.3, .02), D(.85, 15.3, .02), D(.85, 17.0, .02), D(-.85, 17.0, .02)], face, TRIM)
                a0, a1 = sorted((f * back, f * (front + .25)))
                loft(M, at, [(a0, v - 1.15), (a1, v - 1.15), (a1, v + 1.15), (a0, v + 1.15)], 17.3, [(a0, v - .05), (a1 - .9 * (f > 0), v - .05), (a1 - .9 * (f > 0), v + .05), (a0, v + .05)] if f > 0 else [(a0 + .9, v - .05), (a1, v - .05), (a1, v + .05), (a0 + .9, v + .05)], 18.5, PITCHED, foot=PITCHED)
                # a small window over each haunch of the arch, in a case of pale stone
                x = e * (W * .62)
                pierced(M, P, face, shapely.box(x - .62, 9.3, x + .62, 11.0).difference(cusped(x, .32, 9.6, 10.75)), .14, -.02)
                with wearing(M, TRIM=(K.PANE, "#1d2327", 0)):
                    quad(M, [P(x - .5, 9.5, .03), P(x + .5, 9.5, .03), P(x + .5, 10.85, .03), P(x - .5, 10.85, .03)], face, TRIM)
                # and at every corner a drum of eight sides, whose pale head hangs out over it on corbels
                t = at.aside(f * l, e * (w - .2))
                begin = math.pi / 8 + math.atan2(at.d[1], at.d[0])
                o.lathe(M, t.spot, [(2.1, at.y + low), (2.1, at.y + 12.6)], 8, BLANK, start=begin)
                o.lathe(M, t.spot, [(2.1, at.y + 12.4), (2.28, at.y + 12.7), (2.28, at.y + 13.0), (2.42, at.y + 13.2), (2.42, at.y + 16.3), (2.60, at.y + 16.5), (2.60, at.y + 16.8), (2.42, at.y + 16.9), (0, at.y + 16.9)], 8, TRIM, start=begin)
                ring = [(t.spot[0] + 2.42 * math.cos(begin + k * math.pi / 4), t.spot[1] + 2.42 * math.sin(begin + k * math.pi / 4)) for k in range(8)]
                o.battlements(M, ring if np.dot(o.out(np.subtract(ring[1], ring[0])), np.subtract(ring[0], t.spot)) > 0 else ring[::-1], at.y + 16.9, 1.1, .35, True, TRIM, 1.2)


def _chain(M, b, s0, y0, s1, y1, v, deep, n, dip):
    """Half a suspension chain: two heavy blue ribs that part and meet again, with white bracing between, and what hangs from it."""
    u = np.linspace(0, 1, n + 1)
    s = s0 + (s1 - s0) * u
    c = b.at(s, v)
    line = y0 * (1 - u) + y1 * u - dip * 4 * u * (1 - u)
    gap = np.maximum(deep * (4 * u * (1 - u)) ** .62, .74)  # at either end the ribs lie on each other
    lo, hi = line - gap * .5, line + gap * .5
    A, B = np.column_stack([c[:, 0], lo, c[:, 1]]), np.column_stack([c[:, 0], hi, c[:, 1]])
    with _painted(M, BLUE):
        for i in range(n):
            for P, tall in ((A, .66), (B, .72)):  # a box of plates between two broader ones, that lie two deep, on angles
                M.bar(P[i], P[i + 1], .56, tall, K.BOX)
                for e in (1, -1):
                    M.bar(P[i] + (0, e * tall / 2, 0), P[i + 1] + (0, e * tall / 2, 0), .78, .05, K.BAR)
                    M.bar(P[i] + (0, e * (tall / 2 - .04), 0), P[i + 1] + (0, e * (tall / 2 - .04), 0), .70, .05, K.BAR)
                    M.bar(P[i] + (0, e * (tall / 2 - .10), 0), P[i + 1] + (0, e * (tall / 2 - .10), 0), .60, .09, K.BAR)
                with _painted(M, _shade(BLUE, .42)):  # the shade a flange throws on the plate below it, and the underside, where the soot stays: they show from any distance
                    M.bar(P[i] + (0, tall / 2 - .20, 0), P[i + 1] + (0, tall / 2 - .20, 0), .62, .13, K.BAR)
                    M.bar(P[i] - (0, tall / 2 + .035, 0), P[i + 1] - (0, tall / 2 + .035, 0), .74, .06, K.BAR)
            if .74 < max(gap[i], gap[i + 1]) < 1.45:  # and just before that a plate closes what is between them
                M.bar((A[i] + B[i]) / 2, (A[i + 1] + B[i + 1]) / 2, .30, (gap[i] + gap[i + 1]) / 2, K.BOX)
    with _painted(M, WHITE):
        for i in range(1, n):
            if gap[i] > 1.4:
                M.bar(A[i], B[i], .40, .30, K.BOX)
            along = (c[i + 1] - c[i]) / np.linalg.norm(c[i + 1] - c[i])
            spot = lambda x, y, z: (c[i][0] + along[0] * x - along[1] * z, y, c[i][1] + along[1] * x + along[0] * z)
            if gap[i] + gap[i + 1] > 3.2 and i < n - 1:  # the braces of a bay: on either face flat bars, their star and their feet all in one, and a bar between the two
                L = float(np.linalg.norm(c[i + 1] - c[i]))
                star = [((0, lo[i]), (L, hi[i + 1])), ((0, hi[i]), (L, lo[i + 1]))]
                line_ = lambda q, wide: shapely.LineString(q).buffer(wide, cap_style="flat")
                ribs = [line_([(-1, y0 - (y1 - y0) / L), (L + 1, y1 + (y1 - y0) / L)], .33) for y0, y1 in ((lo[i], lo[i + 1]), (hi[i], hi[i + 1]))]
                posts = [shapely.box(x - .155, -999, x + .155, 999) for x in (0, L)]
                web = shapely.union_all([*(line_(q, .115) for q in star), *ribs, *posts]).buffer(.11, join_style="mitre").buffer(-.11, join_style="bevel")  # straight bars, and a small plate cut off square wherever they meet
                room = shapely.Polygon([(.15, lo[i] + .28), (L - .15, lo[i + 1] + .28), (L - .15, hi[i + 1] - .28), (.15, hi[i] - .28)])
                for e in (1, -1):
                    pierced(M, spot, (-along[1] * e, 0, along[0] * e), web.intersection(room), .195 * e, .125 * e, ACCENT)
                for (x0, y0), (x1, y1) in star:
                    M.bar(spot(x0, y0, 0), spot(x1, y1, 0), .20, .08, K.BAR)
            y = float(b.deck(s[i]))
            if lo[i] - y > 1.0:
                M.bar((A[i][0], y + .1, A[i][2]), (A[i][0], lo[i] - .3, A[i][2]), HANGER, sort=K.ROD)
                M.bar((A[i][0], lo[i] - 1.25, A[i][2]), (A[i][0], lo[i] - .30, A[i][2]), .16, .20, K.BAR)
                for e in (1, -1):  # it hangs by a pin between two cheeks that taper down to it
                    cheek = shapely.Polygon([(-.30, lo[i] - .30), (.30, lo[i] - .30), (.13, lo[i] - 1.18), (.07, lo[i] - 1.30), (-.07, lo[i] - 1.30), (-.13, lo[i] - 1.18)])
                    pierced(M, spot, (-along[1] * e, 0, along[0] * e), cheek, .15 * e, .09 * e, ACCENT)
                M.bar(spot(0, lo[i] - 1.12, -.18), spot(0, lo[i] - 1.12, .18), .13, sort=K.ROD)
                M.bar((A[i][0], lo[i] - 1.42, A[i][2]), (A[i][0], lo[i] - 1.22, A[i][2]), .20, sort=K.ROD)
                M.bar((A[i][0], y + .1, A[i][2]), (A[i][0], y + .34, A[i][2]), .34, .34, K.BAR)  # it lands on the edge beam of the deck, behind the parapet
                M.bar((A[i][0], y + .34, A[i][2]), (A[i][0], y + .85, A[i][2]), .24, sort=K.ROD)
                if lo[i] - y > 7:  # and is drawn tight by a turned sleeve halfway up, a collar at either end of it
                    h_ = y + (lo[i] - y) * .42
                    turned = [(.063, -.60), (.078, -.57), (.078, -.43), (.112, -.415), (.112, -.30), (.090, -.285), (.090, .285), (.112, .30), (.112, .415), (.078, .43), (.078, .57), (.063, .60)]
                    o.lathe(M, (A[i][0], A[i][2]), [(r, h_ + h) for r, h in turned], 14, ACCENT)
    return s


def _city_arms():
    """The arms of the City of London as they are carved on the high walk: paint, how far they stand out, outlines (metres along and up). A shield, a helm, two dragons with their wings up."""
    def limb(*q):  # a stroke through these points, each with half its width there
        d = [shapely.Point(x, y).buffer(r, quad_segs=2) for x, y, r in q]
        return shapely.union_all([shapely.union_all([a, b]).convex_hull for a, b in zip(d, d[1:])])
    both = lambda g: [part for m in (g, shapely.affinity.scale(g, -1, 1, origin=(0, 0))) for part in shapely.get_parts(m)]
    body = limb((1.02, 31.35, .20), (1.16, 31.85, .23), (1.06, 32.45, .24), (.96, 32.95, .19), (1.04, 33.35, .12), (.93, 33.65, .12), (.72, 33.62, .07))
    legs = shapely.union_all([limb((.98, 32.75, .10), (.74, 33.02, .07), (.62, 32.92, .07)), limb((.98, 32.3, .10), (.72, 32.35, .06)), limb((1.02, 31.35, .17), (.80, 31.02, .10), (.96, 30.66, .07), (.74, 30.62, .06))])
    tail = limb((1.16, 31.4, .10), (1.42, 31.12, .07), (1.54, 31.5, .06), (1.40, 31.85, .05), (1.52, 32.1, .07))
    tips = ((1.18, 34.72), (1.42, 34.5), (1.56, 34.0), (1.56, 33.4), (1.46, 32.9))
    ribs = shapely.union_all([limb((1.08, 32.85, .07), (*p, .035)) for p in tips])
    skin = shapely.Polygon([(1.08, 32.8), *[q for a, b in zip(tips, tips[1:]) for q in (a, ((a[0] + b[0]) / 2 * .8 + 1.08 * .2, (a[1] + b[1]) / 2 * .8 + 32.85 * .2))], tips[-1]]).buffer(0)
    shield = shapely.Polygon([(-.60, 33.1), (.60, 33.1), (.60, 32.0), (.50, 31.55), (.28, 31.22), (0, 31.02), (-.28, 31.22), (-.50, 31.55), (-.60, 32.0)])
    cross = shapely.box(-.60, 32.2, .60, 32.42).union(shapely.box(-.11, 31, .11, 33.1)).intersection(shield.buffer(-.04))
    helm = limb((0, 33.35, .20), (0, 33.7, .24)).union(limb((-.42, 33.95, .05), (-.18, 34.25, .09), (.18, 34.25, .09), (.42, 33.95, .05))).union(limb((0, 34.2, .12), (0, 34.75, .20), (0, 35.05, .06)))
    scroll = limb((-1.45, 30.42, .08), (-1.1, 30.28, .13), (0, 30.34, .13), (1.1, 30.28, .13), (1.45, 30.42, .08))
    return (("#bdb8a8", .49, both(skin)), ("#e2ded0", .56, both(ribs.union(tail))), ("#e6e2d5", .66, both(body.union(legs))), ("#e2ded3", .60, [shield]), ("#a34a44", .625, [cross]), ("#cfcabb", .66, shapely.get_parts(helm)), ("#dcd8cb", .55, [scroll]))


def tower_bridge(M, b, where, rng):
    from . import spans as S
    L = b.length
    a, z = .385 * L, .655 * L
    if len(at := sorted(b.more.get("piers") or [])) == 2 and at[1] - at[0] > .15 * L:
        a, z = at
    W = float(np.median(b.half))
    water = b.more.get("water", -1e4)
    stone, pale = (K.STONE, "#8b8377", .55), (K.STONE, "#938b7e", .55)  # nineteen courses from the weed to the top, on photographs
    for q in (a, z):
        at = Place(b, q)
        low = S._bed(b, q) - at.y
        lid = min(-.35, float(min(b.deck(q - 10.65), b.deck(q + 10.65))) - at.y - .3)  # the road runs downhill from the tower: the pier's top keeps under it
        # the pier: long and straight-sided with round ends up and down the river, bigger below
        turn = np.linspace(0, math.pi, 25)
        nose = lambda p, v: [(p * math.cos(t), e * (v + 7.6 * math.sin(t))) for e, way in ((1, turn), (-1, turn[::-1])) for t in way]
        with wearing(M, BLANK=stone, TRIM=pale):
            foot = water - at.y + 1.2 if water > -1e3 else low + 1
            loft(M, at, nose(10.8, W + 11.15), foot - .01, nose(10.8, W + 11.15), foot, BLANK, top=TRIM)
            _girt(M, at, [nose(10.95, W + 11.3), nose(10.8, W + 11.15)], [low, foot], BLANK)
            _girt(M, at, [nose(10.65, W + 11.0)] * 2, [foot, lid], BLANK)
            for h in (-2.05, -1.62, -1.2):  # three thin mouldings
                ledge(M, at, nose(10.65, W + 11.0), h - .16, h, .13)
            if water > -1e3:  # up and down the river a cutwater stands before its foot, upright, with a sloping head
                rise = min(5.0, -2.6 - foot)
                for e, way in ((1, turn), (-1, turn[::-1])) if rise > 1 else ():
                    swell = [[(10.6 * math.cos(t), e * (W + 11.0 + (7.62 + 2.6 * min(1, (1 - i / 7) / .43) * math.sin(t) ** 1.5) * math.sin(t))) for t in way] for i in range(8)]
                    _girt(M, at, swell, [foot + rise * i / 7 for i in range(8)], BLANK, closed=False)
            loft(M, at, nose(10.65, W + 11.0), lid - .01, nose(10.65, W + 11.0), lid, BLANK, top=LEVEL)
            for e in (1, -1):  # a parapet round each nose, and the drivers' cabins
                rim = lambda k: [(10.4 + k, e * (W + 1.2)), *(((10.4 + k) * math.cos(t), e * (W + 11.0 + (7.35 + k) * math.sin(t))) for t in turn), (-10.4 - k, e * (W + 1.2))]
                _girt(M, at, [rim(.28)] * 2, [lid, .85], BLANK, closed=False)  # one wall, not a box to every bend: between two of those a black slit stood open
                _girt(M, at, [rim(-.28)] * 2, [lid, .85], BLANK, closed=False, inward=True)
                for p0, p1, p2, p3 in zip(rim(-.28), rim(-.28)[1:], rim(.28)[1:], rim(.28)):
                    quad(M, [at(*p, .85) for p in (p0, p1, p2, p3)], (0, 1, 0), TRIM)
            for e in (1, -1):  # the steel parapets end against stone posts, from which that of the pier goes round
                for p in (10.4, -10.4):
                    v = sorted((e * (W - .5), e * (W + .25)))
                    block(M, at, p - .36, p + .36, *v, lid, 1.42, BLANK)
                    block(M, at, p - .44, p + .44, v[0] - .08, v[1] + .08, 1.42, 1.58, TRIM, foot=True)
                    block(M, at, p - .26, p + .26, *sorted((e * (W + .2), e * (W + 1.3))), lid, .85, BLANK, top=TRIM)
            for e in (1, -1):  # flagstones, with an iron channel along the parapet's foot
                floor = shapely.Polygon([(x, e * v) for x, v in [(10.1, W + .3), *((10.1 * math.cos(t), W + 11.0 + 7.05 * math.sin(t)) for t in turn), (-10.1, W + .3)]]).buffer(0)
                inner = floor.buffer(-.34, join_style="mitre")
                _flags(M, at, inner, lid + .02, int(q) + e)
                with wearing(M, LEVEL=(K.METAL, "#2a2b2a", 0)):
                    for t in triangles(shapely.geometry.polygon.orient(floor.difference(inner), 1.0)):
                        quad(M, [at(*k, lid + .012) for k in t], (0, 1, 0), LEVEL)
                o_ = at.aside(-6.6, e * (W + 15.6))  # a lamp of the Corporation's
                with _painted(M, NAVY):
                    o.lathe(M, o_.spot, [(.24, at.y + lid), (.24, at.y + lid + .35), (.15, at.y + lid + .5), (.13, at.y + lid + 1.1), (.075, at.y + lid + 1.25), (.055, at.y + 3.4), (.10, at.y + 3.45), (.10, at.y + 3.52), (.05, at.y + 3.6)], 16, ACCENT)
                    o.lathe(M, o_.spot, [(.27, at.y + 4.28), (.29, at.y + 4.33), (.10, at.y + 4.56), (.05, at.y + 4.62), (.03, at.y + 4.8)], 6, ACCENT)
                    for t in np.arange(6) * math.pi / 3:
                        u_ = np.array([math.cos(t), 0, math.sin(t)])
                        M.bar(o_(0, 0, 3.6) + u_ * .14, o_(0, 0, 4.3) + u_ * .26, .022, .022, K.BAR)
                with wearing(M, GLASS=(K.METAL, "#d8d4c6", 0)):
                    o.lathe(M, o_.spot, [(.12, at.y + 3.62), (.235, at.y + 4.28)], 6, GLASS)
            hut = at.aside(0, -(W + 12.4))  # one stone cabin with a band of windows under a flat lead roof, and its flagstaff
            with wearing(M, BLANK=(K.STONE, "#a89e8d", .5), LEVEL=(K.METAL, "#6d726f", 0), GLASS=(K.PANE, "#2a3236", 5), TRIM=(K.STONE, "#b5ad9d", WHOLE)):
                block(M, hut, -2.6, 2.6, -1.9, 1.9, lid, 1.12, BLANK)
                block(M, hut, -2.72, 2.72, -2.02, 2.02, lid, lid + .22, TRIM)
                block(M, hut, -2.70, 2.70, -2.0, 2.0, 1.12, 1.24, TRIM, foot=True)
                block(M, hut, -2.42, 2.42, -1.72, 1.72, 1.24, 2.5, GLASS)
                for p in (-2.48, 0, 2.48):
                    for v in (-1.78, 1.78):
                        block(M, hut, p - .14, p + .14, v - .14, v + .14, 1.24, 2.5, BLANK)
                block(M, hut, -2.75, 2.75, -2.05, 2.05, 2.5, 2.62, TRIM, foot=True)
                block(M, hut, -3.0, 3.0, -2.3, 2.3, 2.62, 2.74, LEVEL, foot=True)
                block(M, hut, -2.9, 2.9, -2.2, 2.2, 2.74, 2.84, LEVEL)
            with _painted(M, WHITE):  # window frames: posts, a bar across, a rim; and a door
                for lo, hi, put in ((-2.34, 2.34, lambda u, h, e: hut(u, e * 1.76, h)), (-1.64, 1.64, lambda u, h, e: hut(e * 2.46, u, h))):
                    for e in (1, -1):
                        for h in (1.27, 2.05, 2.47):
                            M.bar(put(lo, h, e), put(hi, h, e), .06, .055, K.BAR)
                        for u in np.linspace(lo, hi, 7 if hi > 2 else 5):
                            M.bar(put(u, 1.25, e), put(u, 2.5, e), .055, .06, K.BAR)
                M.bar(hut(2.0, 0, 2.8), hut(2.0, 0, 9.0), .09, sort=K.ROD)
            with _painted(M, NAVY):
                block(M, hut, .55, 1.45, 1.9, 2.07, lid + .02, 2.3, ACCENT)
            with wearing(M, TRIM=(K.STONE, "#b5ad9d", WHOLE)):  # its door case stands out from the wall and takes the place of a window
                for x0, x1, h0, h1 in ((.33, .55, lid, 2.5), (1.45, 1.67, lid, 2.5), (.33, 1.67, 2.3, 2.5)):
                    block(M, hut, x0, x1, 1.7, 2.14, h0, h1, TRIM, foot=True)
        _london_tower(M, b, q, W, 1 if q == a else -1)
    ends = max(5.0, a - 93.0), min(L - 5, z + 93.0)
    for q in ends:
        _bank_gate(M, b, q, W)
    # the high walks, two deep boxes of lattice
    p, q = a + 5.3, z - 5.3
    k = 2 * round((q - p) / 3.0 / 2)
    s = np.linspace(p, q, k + 1)
    ya, yz = float(b.deck(a)), float(b.deck(z))
    lvl = max(ya, yz)
    # four metres seventy from flange to rail, thirty-one over the road: measured on a photograph from the river, on the tower's own known heights. What follows is told in older, taller figures
    tall = lambda h: lvl + float(np.interp(h, (28.08, 30.05, 34.30, 34.80), (31.0, 32.75, 35.05, 35.65))) + max(h - 34.8, 0) * .69 + min(h - 28.08, 0) * .69
    for side in (1, -1):
        for inner in (0, 1):
            v = side * (W * .82 - inner * 3.7)
            c = b.at(s, v)
            at_ = lambda i, h: (float(c[i][0]), tall(h), float(c[i][1]))
            with _painted(M, "#6c9ab4"):
                for i in range(0, k, 2):
                    M.bar(at_(i, 34.46), at_(i + 2, 34.46), .55, .36, K.BOX)
                    M.bar(at_(i, 34.72), at_(i + 2, 34.72), .72, .16, K.BAR)
                    M.bar(at_(i, 29.93), at_(i + 2, 29.93), .50, .24, K.BOX)
                    M.bar(at_(i, 29.20), at_(i + 2, 29.20), .30, 1.28, K.BAR)
                    M.bar(at_(i, 28.30), at_(i + 2, 28.30), .62, .38, K.BOX)
            length = q - p
            n = 4 * round(length / 1.85 / 4)  # thirty-two bays, counted on a photograph from the river
            f = lambda u, h: tuple(np.array(at_(0, h)) * (1 - u / n) + np.array(at_(k, h)) * (u / n))  # u: bays along
            lo, hi, over = 30.05, 34.30, .94  # two thirds of its height are flat bars in the open, that cross once to a bay
            with _painted(M, WHITE):
                for i in range(n):
                    for u0, u1 in ((i + .5 - over / 2, i + .5 + over / 2), (i + .5 + over / 2, i + .5 - over / 2)):
                        M.bar(f(u0, lo), f(u1, hi), .09, .27, K.BAR)
            if True:  # along its foot, bay by bay, a blue panel with leaves cast in it, between broad posts
                w_ = lambda u, h, z: np.array(f(u, h)) + np.array([at.n[0], 0, at.n[1]]) * (z * side * (-1 if inner else 1))
                fan = shapely.Polygon([(.42 * math.cos(x), .62 * math.sin(x)) for x in np.linspace(0, math.pi, 11)])
                leaves = fan.difference(shapely.union_all([shapely.LineString([(.10 * math.cos(x), .14 * math.sin(x)), (.36 * math.cos(x), .53 * math.sin(x))]).buffer(.022, cap_style="flat") for x in np.linspace(.5, math.pi - .5, 5)]))
                away_ = side * (-1 if inner else 1)
                with _painted(M, "#cfd3d0"):  # a white half round of leaves that stands on the foot of a blue panel
                    for i in range(n):
                        for part in triangles(shapely.geometry.polygon.orient(leaves, 1.0)):
                            quad(M, [w_(i + .5 + x, 28.78 + h, .19) for x, h in part], (at.n[0] * away_, 0, at.n[1] * away_), ACCENT)
                with _painted(M, "#7fa9c0"):
                    for i in range(n + 1):
                        M.bar(w_(i, 28.5, .18), w_(i, 29.9, .18), .16, .26, K.BAR)
                    for i in range(n):  # a rim round each panel
                        for h in (28.68, 29.68):
                            M.bar(w_(i + .10, h, .19), w_(i + .90, h, .19), .08, .12, K.BAR)
                for u in () if inner else (n * .25, n * .75):  # two stout posts with a shield
                    outward = (at.n[0], 0, at.n[1])
                    for paint, h0, h1, thick, wide, off in (("#6c9ab4", 28.0, 35.1, .74, 2.75, 0), ("#7fa9c0", 35.1, 35.35, .92, 3.0, 0), ("#7fa9c0", 28.6, 35.1, .92, .34, 1.2), ("#7fa9c0", 28.6, 35.1, .92, .34, -1.2), ("#9db6c2", 30.3, 34.6, .80, 1.75, 0), ("#a33c36", 31.9, 33.2, .88, .62, 0), ("#d8d3c6", 32.0, 33.1, .91, .20, 0), ("#d8d3c6", 32.45, 32.7, .91, .5, 0), ("#a33c36", 33.35, 33.7, .88, .30, 0), ("#a33c36", 31.2, 31.6, .88, .85, 0)):
                        with _painted(M, paint):
                            M.bar(w_(u + off / (length / n), h0, 0), w_(u + off / (length / n), h1, 0), wide, thick, K.BAR, up=outward)
        v0, v1 = side * (W * .82), side * (W * .82 - 3.7)
        for h, paint, sg in ((35.0, "#8d9699", 1), (34.7, "#4d5557", -1), (29.0, "#6b6f6d", 1), (28.4, "#2c2d2a", -1)):  # their undersides, girder by girder, are the darkest thing on the bridge
            with _painted(M, paint):
                kind = ACCENT
                for i in range(0, k, 2):
                    A, B, C, D = b.at(s[i], v0), b.at(s[i + 2], v0), b.at(s[i + 2], v1), b.at(s[i], v1)
                    quad(M, [(e[0], tall(h), e[1]) for e in (A, B, C, D)], (0, sg, 0), kind)
        with _painted(M, "#3a3d3a"):
            for i in range(0, k + 1):
                A, B = b.at(s[i], v0 - side * .3), b.at(s[i], v1 + side * .3)
                M.bar((A[0], tall(28.22), A[1]), (B[0], tall(28.22), B[1]), .16, .34, K.ROLLED)
        for u in (k // 4, k - k // 4) if side > 0 else ():  # the upstream walk alone flies them
            with _painted(M, WHITE):
                staff = Place(b, float(s[u]), side * (W * .82 - .5), lvl)
                _union_flag(M, staff, tall(35.0) - lvl)
        # the arms of the City in the middle: a carved white panel between two blue posts, a gold crown on its peak
        mid = b.at((p + q) / 2, v0)
        X = lambda along, h, z: (float(mid[0]) + at.d[0] * 1.35 * along + at.n[0] * side * z, lvl + 31.0 + (h - 28.0) * .69, float(mid[1]) + at.d[1] * 1.35 * along + at.n[1] * side * z)  # more than three bays wide
        face = (at.n[0] * side, 0, at.n[1] * side)
        with _painted(M, "#6c9ab4"):
            for e in (1, -1):
                M.bar(X(e * 1.95, 28.0, .1), X(e * 1.95, 36.5, .1), .62, .80, K.BAR)
                M.bar(X(e * 1.95, 36.5, .1), X(e * 1.95, 36.8, .1), .86, 1.02, K.BAR)
                M.bar(X(e * 1.95, 36.8, .1), X(e * 1.95, 37.3, .1), .56, .60, K.BAR)
            M.bar(X(-1.7, 29.0, .1), X(1.7, 29.0, .1), .7, 1.38, K.BAR)
        ogee = [(-1.65, 30.0), (1.65, 30.0), (1.65, 34.7), (1.35, 35.2), (.80, 35.45), (.30, 35.75), (0, 36.0), (-.30, 35.75), (-.80, 35.45), (-1.35, 35.2), (-1.65, 34.7)]
        with _painted(M, "#77756b"):  # the ground lies in the shade of what is carved on it
            for t in triangles(shapely.geometry.polygon.orient(shapely.Polygon(ogee), 1.0)):
                quad(M, [X(a_, h, .42) for a_, h in t], face, ACCENT)
                quad(M, [X(a_, h, -.30) for a_, h in t], tuple(-c for c in face), ACCENT)
        with _painted(M, "#a9803f"):
            for (a0, h0), (a1, h1) in zip(ogee[2:], ogee[3:]):  # a gilt moulding along its head
                M.bar(X(a0, h0, .4), X(a1, h1, .4), .24, .30, K.BAR)
        for paint, z_, parts in _city_arms():
            with _painted(M, paint):
                for part in parts:
                    pierced(M, X, face, part, z_, .42, ACCENT)
        with wearing(M, ACCENT=(K.METAL, "#b98f35", 0)):
            for h0, h1, r_ in ((35.8, 36.05, 1.30), (36.05, 36.5, 1.05), (36.5, 36.85, 1.25), (36.85, 37.15, .80), (37.15, 37.4, .42)):  # the crown: a rim, its cap, and an orb with a cross
                M.bar(X(0, h0, .1), X(0, h1, .1), r_, sort=K.ROD)
            M.bar(X(0, 37.4, .1), X(0, 38.7, .1), .16, sort=K.ROD)
            M.bar(X(-.40, 38.15, .1), X(.40, 38.15, .1), .15, .17, K.BAR)
            for e in (1, -1):
                for a_ in (.55, .95, 1.35):
                    M.bar(X(e * a_, 35.1, .1), X(e * a_, 36.1 - a_ * .12, .1), .09, .09, K.BAR)
    # chains
    for f, g, e in ((a - 6.4, ends[0], -1), (z + 6.4, ends[1], 1)):
        pin = f + (g - f) * .69
        for side in (1, -1):
            v = side * (W - .46)  # the parapet stands outside the hangers
            yf, yp, yg = float(b.deck(f)) + 31.0, float(b.deck(pin)) + 2.3, float(b.deck(g)) + 12.6
            v = side * (W - .46 + .25 * np.linspace(1, 0, 17) ** 12)  # it leans out a hand's breadth, to the middle of its turret
            _chain(M, b, f, yf, pin, yp, v, 4.0, 16, 4.0)
            v = side * (W - .46)
            slot = Place(b, f, side * (W - .21), yf)  # they go in through a dark slot in the turret, under a thin hood of stone
            with wearing(M, TRIM=(K.STONE, "#b5ac9c", WHOLE)):
                with wearing(M, TRIM=(K.METAL, "#14171a", 0)):  # the slot itself
                    block(M, slot, *sorted((-e * .3, e * .56)), -.46, .46, -1.05, 1.35, TRIM)
                for v0, v1, h0, h1, stand in ((-.62, -.46, -1.05, 1.35, .60), (.46, .62, -1.05, 1.35, .60), (-.70, .70, 1.35, 1.50, .82), (-.42, .42, 1.50, 1.62, .70), (-.62, .62, -1.20, -1.05, .66)):
                    block(M, slot, *sorted((-e * .3, e * stand)), v0, v1, h0, h1, TRIM, foot=True)
            _chain(M, b, pin, yp, g - e * 4.1, yg, v, 2.2, 8, 1.1)
            end = Place(b, g)  # and beyond the gate a tie goes down into the ground
            with _painted(M, BLUE):
                M.bar(end(e * 4.0, v, 10.2), end(e * 15.5, v, -1.2), .46, .62, K.BOX)
            c = Place(b, pin, v, yp)
            low_ = float(b.deck(pin)) - yp
            with _painted(M, BLUE):  # the block the pin rests on, set into the parapet, with the City's arms on it
                block(M, c, -1.05, 1.05, -.42, .66, low_ - 1.5, low_ + 1.02, ACCENT)
                block(M, c, -1.2, 1.2, -.5, .74, low_ + 1.02, low_ + 1.2, ACCENT, foot=True)
                block(M, c, -1.2, 1.2, -.5, .74, low_ - .62, low_ - .44, ACCENT, foot=True)
            for paint, a0, h0, h1, z_ in ((WHITE, .78, -.34, .92, .675), ("#9c3a34", .09, -.02, .66, .69), ("#9c3a34", .28, .30, .46, .69)):
                with _painted(M, paint):
                    quad(M, [c(-a0, side * z_, low_ + h0), c(a0, side * z_, low_ + h0), c(a0, side * z_, low_ + h1), c(-a0, side * z_, low_ + h1)], (at.n[0] * side, 0, at.n[1] * side), ACCENT)
            for r, t, col in ((1.25, .5, BLUE), (.95, .58, WHITE), (.62, .7, "#a3271f")):
                with _painted(M, col):
                    M.bar(c(0, -t, 0), c(0, t, 0), 2 * r, sort=K.ROD)
                    for x in (1, -1):
                        o_ = [c(math.cos(h) * r, x * t, math.sin(h) * r) for h in np.linspace(0, 2 * math.pi, 17)[:-1]]
                        quad(M, o_, (at.n[0] * x, 0, at.n[1] * x), ACCENT)
    # under the road: arched girders on the lifting span, deep plates on the hung ones
    q0, q1 = a + 10.4, z - 10.4
    k = 20
    s = np.linspace(q0, q1, k + 1)
    u = np.linspace(-1, 1, k + 1)
    deep = 1.3 + 4.6 * np.abs(u) ** 1.7
    for v in np.linspace(-W + .5, W - .5, 4):
        c, y = b.at(s, v), b.deck(s)
        A = np.column_stack([c[:, 0], y - .55, c[:, 1]])
        B = np.column_stack([c[:, 0], y - .55 - deep, c[:, 1]])
        for i in range(k):
            with _painted(M, "#58809a" if abs(v) > W - 1 else "#3c6a83"):  # one blue all through, its posts nearly as broad as its flanges
                M.bar(A[i], A[i + 1], .5, .5)
                M.bar(B[i], B[i + 1], .55, .6)
                M.bar(A[i], B[i], .36, .46)
                M.bar(*((A[i + 1], B[i]) if u[i] < -1e-6 else (A[i], B[i + 1])), .34, .4)
    for i in range(k + 1):  # tied across, low down, which makes its underside dark
        l, m = b.at(s[i], -W + .5), b.at(s[i], W - .5)
        with _painted(M, "#2f566c"):
            for h, tall in ((.55 + deep[i] * .5, .7), (.55 + deep[i], .4)):
                M.bar((l[0], float(b.deck(s[i])) - h, l[1]), (m[0], float(b.deck(s[i])) - h, m[1]), .26, tall, K.ROLLED)
    st = S._stations(b, ends[0], ends[1], a - 10.6, a + 10.6, z - 10.6, z + 10.6)
    with _painted(M, BLUE):
        S.lie(M, b, st, lambda k: -b.wide(k), lambda k: b.wide(k), -.35, ACCENT, up=False)
        for e in np.arange(ends[0] + 4, ends[1] - 4, 5.0):
            if abs(e - a) < 12 or abs(e - z) < 12:
                continue
            l, r, y = b.at(e, -W), b.at(e, W), float(b.deck(e))
            M.bar((l[0], y - .95, l[1]), (r[0], y - .95, r[1]), .35, 1.1, K.ROLLED)
    on = st[(st >= ends[0]) & (st <= ends[1])]
    dusk = _shade(NAVY, .42)
    for paint, steps in ((NAVY, ((-.20, .38, -.04, .16), (-.12, .30, -.50, -.22))), (dusk, ((.0, .18, -.22, -.04),))):  # its edge as photographs have it: a cornice, a hollow in shade, a broad bead
        with _painted(M, paint):
            for out, thick, h0, h1 in steps:
                for v0, v1, side in S.both(b, out, thick):
                    S.beam(M, b, on, v0, v1, h0, h1, ACCENT)
    for part in (on[on <= q0], on[on >= q1]):  # beneath it a girder's black web, with a gilt head under every third post, and its blue flange in two steps; over the arch there is none
        if len(part) < 2:
            continue
        for paint, out, thick, h0, h1 in (("#1d2833", .06, .20, -1.20, -.50), (NAVY, -.06, .36, -1.34, -1.20), (NAVY, -.14, .46, -1.50, -1.34)):
            with _painted(M, paint):
                for v0, v1, side in S.both(b, out, thick):
                    S.beam(M, b, part, v0, v1, h0, h1, ACCENT)
    # the parapet: navy posts and rails round panels of white quatrefoils
    for g0, g1 in ((ends[0] + 4, a - 11), (a + 11, z - 11), (z + 11, ends[1] - 4)):
        n = max(1, round((g1 - g0) / 1.32))
        e = np.linspace(g0, g1, n + 1)
        for side in (1, -1):
            for i in range(n + 1):
                p0 = Place(b, e[i], side * (W + .02))
                great = i % 12 == 0
                with _painted(M, NAVY):
                    M.bar(p0(0, 0, -.2), p0(0, 0, 1.62 if great else 1.27), *((.5, .46) if great else (.44, .34) if i % 3 == 0 else (.2, .26)), K.BAR)
                if great:  # the shields on the stouter posts
                    for g, paint, x, h0, h1 in ((.02, WHITE, .3, .55, 1.15), (.03, "#a3271f", .09, .58, 1.12), (.03, "#a3271f", .26, .82, .92)):
                        with _painted(M, paint):
                            M.bar(p0(0, side * 0, h0), p0(0, 0, h1), .46 + 2 * g, x, K.BAR, up=(p0.d[0], 0, p0.d[1]))
                if i % 3 == 0:
                    if not great:  # a red panel with a pointed head, let into the post
                        with _painted(M, "#a3271f"):
                            M.bar(p0(0, side * .175, .40), p0(0, side * .175, 1.02), .17, .02, K.BAR, up=(p0.n[0], 0, p0.n[1]))
                            M.bar(p0(0, side * .175, 1.0), p0(0, side * .175, 1.12), .09, .02, K.BAR, up=(p0.n[0], 0, p0.n[1]))
                    if g0 != a + 11:
                        with wearing(M, ACCENT=(K.METAL, "#d9a23a", 0)):  # a lion's head, simplified
                            for wide, h0, h1, z in ((.27, -1.00, -.70, .02), (.20, -1.05, -.66, .03), (.17, -.96, -.76, .09)):
                                M.bar(p0(0, side * (z - .06), h0), p0(0, side * (z - .06), h1), wide, .10, K.BAR, up=(p0.n[0], 0, p0.n[1]))
                if i == n:
                    continue
                p1 = Place(b, e[i + 1], side * (W + .02))
                with _painted(M, NAVY):
                    M.bar(p0(0, 0, 1.23), p1(0, 0, 1.23), .28, .10, K.BAR)
                    if i % 3 == 0:  # its cap runs through over the posts, jointed at every third
                        p3 = Place(b, e[min(i + 3, n)], side * (W + .02))
                        M.bar(p0(0, 0, 1.315), p3(0, 0, 1.315), .40, .09, K.BAR)
                        M.bar(p0(0, 0, 1.385), p3(0, 0, 1.385), .30, .06, K.BAR)
                    M.bar(p0(0, 0, .22), p1(0, 0, .22), .26, .24, K.BAR)
                with _painted(M, WHITE):
                    M.bar(p0(0, 0, .77), p1(0, 0, .77), .07, .88, K.PIERCED)
            if b.road:
                edge = b.road[1] if side > 0 else b.road[0]
                with _painted(M, BLUE):  # solid bars, since one walks along it and sees it end on
                    k = np.linspace(g0, g1, max(2, round((g1 - g0) / 2.0)) + 1)
                    p = [Place(b, q, edge + side * .22) for q in k]
                    for p0, p1 in zip(p, p[1:]):
                        M.bar(p0(0, 0, S.KERB), p0(0, 0, 1.17), .07, .07, K.BAR)
                        M.bar(p0(0, 0, 1.14), p1(0, 0, 1.14), .06, .05, K.BAR)
                        M.bar(p0(0, 0, .28), p1(0, 0, .28), .045, .045, K.BAR)
                        for u in np.linspace(0, 1, 15)[1:-1]:
                            c = p0(0, 0, 0) * (1 - u) + p1(0, 0, 0) * u
                            M.bar(c + (0, .28, 0), c + (0, 1.13, 0), .018, sort=K.BAR)
    # the way up from either bank
    for a0, z0 in ((0.0, ends[0] - 4), (ends[1] + 4, L)):
        if z0 - a0 > 3:
            with wearing(M, BLANK=stone, TRIM=pale):
                k = np.unique(np.r_[a0, st[(st > a0) & (st < z0)], z0])
                for side in (1, -1):
                    S.stand(M, b, k, lambda t: side * b.wide(t), np.array([S._bed(b, t) for t in k]), b.deck(k), BLANK, side)
                    S.beam(M, b, k, *((lambda t: b.wide(t) - .4, lambda t: b.wide(t)) if side > 0 else (lambda t: -b.wide(t), lambda t: -b.wide(t) + .4)), .1, 1.05, BLANK, top=False)
                    S.beam(M, b, k, *((lambda t: b.wide(t) - .5, lambda t: b.wide(t) + .1) if side > 0 else (lambda t: -b.wide(t) - .1, lambda t: -b.wide(t) + .5)), 1.05, 1.25, TRIM)


def layout(b) -> None:
    """What goes where on a deck that is known: strips from left to right, (v0, v1, metres over the deck, use, (lanes on, lanes back))."""
    was = b.more.get("layout")
    if not was or b.strips:
        return
    if b.road is not None and b.more.get("road"):
        b.road = b.more["road"]
    if b.more.get("half"):
        b.half = np.full_like(b.half, b.more["half"])
    if was == "goldengate":  # from Marin: walkers on the bay's side, bicycles on the ocean's
        b.strips = [(-12.9, -9.8, .17, "foot", (0, 0)), (-9.4, 9.4, 0, "cars", (3, 3)), (9.8, 12.9, .17, "cycle", (1, 1))]
    elif was == "brooklyn":  # since 2021 the innermost lane towards Manhattan is for bicycles
        b.strips = [(-12.8, -3.5, 0, "cars", (0, 3)), (-2.7, 2.7, b.more["prom"], "foot", (0, 0)), (3.5, 6.1, 0, "cycle", (1, 1)), (6.4, 12.8, 0, "cars", (2, 0))]
    elif was == "towerbridge":  # a roadway of 35 feet and footways of twelve and a half
        b.strips = [(-8.2, -5.6, .17, "foot", (0, 0)), (-5.33, 5.33, 0, "cars", (1, 1)), (5.6, 8.2, .17, "foot", (0, 0))]  # up to the hangers
    elif was == "manhattan":  # from Manhattan: trains beneath the upper roads, a path of its own either side
        b.strips = [(-17.7, -15.2, 0, "cycle", (1, 1)), (-13.9, -6.8, 0, "rail", (1, 1)), (-13.9, -6.8, 6.1, "cars", (0, 2)), (-5.5, 5.5, 0, "cars", (2, 1)), (6.8, 13.9, 0, "rail", (1, 1)), (6.8, 13.9, 6.1, "cars", (2, 0)), (15.2, 17.7, 0, "foot", (0, 0))]
    elif was == "galata":  # trams in the middle, three lanes either side of them, and room for the anglers
        b.strips = [(-20.6, -14.6, .17, "foot", (0, 0)), (-14.3, -3.9, 0, "cars", (0, 3)), (-3.5, 3.5, 0, "rail", (1, 1)), (3.9, 14.3, 0, "cars", (3, 0)), (14.6, 20.6, .17, "foot", (0, 0))]
    if b.strips:
        north = b.c[-1][1] < b.c[0][1]
        if north == (was != "brooklyn"):  # drawn the other way
            b.strips = [(-v1, -v0, up, use, (back, on)) for v0, v1, up, use, (on, back) in b.strips[::-1]]


def _galata(M, b, where, rng):
    from .galata import galata
    galata(M, b, where, rng)


def _rialto(M, b, where, rng):
    from .rialto import rialto
    rialto(M, b, where, rng)


def _ronda(M, b, where, rng):
    from .ronda import ronda
    ronda(M, b, where, rng)


def _ironarch(M, b, where, rng):
    from .ironarch import ironarch
    ironarch(M, b, where, rng)


def _hungerford(M, b, where, rng):
    from . import hungerford
    (hungerford.railway if b.more["build"] == "hungerford" else hungerford.footbridge)(M, b, where, rng)


MAKE = {"tower bridge": tower_bridge, "galata": _galata, "rialto": _rialto, "ronda": _ronda, "ironarch": _ironarch, "hungerford": _hungerford, "jubilee": _hungerford, "ironlower": lambda M, b, where, rng: None}  # (the lower deck of Luís I hangs from what the upper one stands on)

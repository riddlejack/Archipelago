"""Three of India: the arch of buff sandstone that ends Delhi's great avenue; Bombay's gateway to the sea, of yellow basalt with towers and pierced screens; and Jaipur's palace of
the winds, a hill of small bay windows behind which the ladies of the court watched the street. Plans are the map's, evened out about their axes."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..buildings import ACCENT
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, WHOLE, quad, wearing
from .danube import _deck
from .domes import Wall, _arched, _band, _cusps, _frame, _frustum, _gon, _loop, _ring, _solid, _turn, _walls
from .venice import _pointed

GATE, WAY, WINDS = "India Gate", "Gateway of India", "Hawa Mahal"
ROWS = [
    dict(name=GATE, at=(28.612932, 77.229491), front=(28.612936, 77.229392), way=92.4),
    dict(name=WAY, at=(18.921963, 72.834561), front=(18.922033, 72.834503), way=141.7),
    dict(name=WINDS, at=(26.923759, 75.826720), front=(26.923873, 75.826886), way=284.6, level="front"),
]
PALACE = [(1.6, -42.9), (1.6, 31), (30, 31), (30, 25), (46, 24.9), (46, 14.4), (55.1, 14.4), (55.2, -78.8), (37.6, -78.9), (37.6, -42.9)]
COURTS = [shapely.box(11.4, -9, 28.6, 11), shapely.box(36.4, -15.2, 51.4, 5.2)]


def ground(name: str) -> list:
    if name == GATE:
        return [(0, -14.8), (0, 14.8), (19.3, 14.8), (19.3, -14.8)]
    if name == WAY:
        return _loop(_gateway_plan())
    return [(0, -20.5), (0, 20.5), (1.6, 20.5), *PALACE[1:], PALACE[0], (1.6, -20.5)]


def wear(name: str) -> dict:
    wall, trim, floor, size = {GATE: ("#c6ab84", "#ccb28d", "#b09a7b", .95), WAY: ("#c3a174", "#cbab7f", "#ab9270", .7), WINDS: ("#c8765c", "#efe2d3", "#b59684", 0)}[name]
    wall_ = (K.PLASTER if name == WINDS else K.STONE, wall, size)
    return {BLANK: wall_, TRIM: (K.PLASTER if name == WINDS else K.STONE, trim, 0 if name == WINDS else WHOLE), LEVEL: (K.PLASTER, floor, 0), GLASS: (K.PANE, "#2a2422", 0), PITCHED: (K.PLASTER, "#cd7f68" if name == WINDS else floor, 0),
            SHEET: (K.PLASTER, "#8d4a3a" if name == WINDS else "#5f4c33", 0), TIMBER: (K.WOOD, "#4b3324", .3), IRON: (K.METAL, "#4c4133", 0), GILT: (K.GOLD, "#cf9f3c", 0), ACCENT: (K.STONE, "#9c5b45", .8)}


def _coping(W, x0, x1, y0, y1, z0, z1, kind=BLANK) -> None:
    """A low wall that is seen from behind as well."""
    q = W.P((x0 + x1) / 2, 0, (z0 + z1) / 2)
    W.M.box((q[0], q[2]), W.d, ((x1 - x0) / 2, (z1 - z0) / 2), W.S.y + y0, W.S.y + y1, kind)


def _barrel(M, S, a, b, w, y, rise, n, kind=BLANK, coffers=0, point=False) -> None:
    """The vault of a passage w wide from a to b on the plan, seen from below; `coffers` rows of sunk squares along it."""
    a, b = np.array(a, float), np.array(b, float)
    L = math.dist(a, b)
    d = (b - a) / L
    s = np.array([-d[1], d[0]])
    if point:
        q = np.array(_pointed(0, w, y - 1, y, rise, n).exterior.coords)[2:-1]
        prof = [tuple(p) for p in q]
    else:
        prof = [(w / 2 * math.cos(t), y + rise * math.sin(t)) for t in np.linspace(0, math.pi, 2 * n + 1)]
    mid = (0, y)
    out = lambda p, k: (p[0] + (p[0] - mid[0]) / math.hypot(p[0] - mid[0], p[1] - mid[1] + 1e-6) * k, p[1] + (p[1] - mid[1]) / math.hypot(p[0] - mid[0], p[1] - mid[1] + 1e-6) * k)

    def P(p, t):
        c = S.w(*(a + d * t + s * p[0]))
        return c[0], S.y + p[1], c[1]

    def face(p, q, t0, t1, k=kind, up=1.0):
        m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
        n_ = np.array(P((m[0] * .5, y + (m[1] - y) * .5), (t0 + t1) / 2)) - np.array(P(m, (t0 + t1) / 2))
        quad(M, [P(p, t0), P(q, t0), P(q, t1), P(p, t1)], tuple(n_ * up), k)
    for p, q in zip(prof, prof[1:]):
        if not coffers:
            face(p, q, 0, L)
            continue
        e = .16
        A, B = (tuple(np.array(p) + (np.array(q) - p) * k) for k in (e, 1 - e))
        face(p, A, 0, L)
        face(B, q, 0, L)
        l = L / coffers
        for i in range(coffers):
            t0, t1 = l * (i + .13), l * (i + .87)
            face(A, B, l * i, t0)
            face(A, B, t1, l * (i + 1))
            A1, B1 = out(A, .34), out(B, .34)
            face(A1, B1, t0, t1)
            for g, h, x in ((A, A1, B), (B, B1, A)):
                c = np.array(P(x, (t0 + t1) / 2)) - np.array(P(g, (t0 + t1) / 2))
                quad(M, [P(g, t0), P(h, t0), P(h, t1), P(g, t1)], tuple(c), kind)
            for t, x in ((t0, 1), (t1, -1)):
                c = np.array(P(A, t + x)) - np.array(P(A, t))
                quad(M, [P(A, t), P(B, t), P(B1, t), P(A1, t)], tuple(c), kind)


# ------------------------------------------------------------------------------------------------ India Gate

BAND1, BAND2, FRIEZE, LEDGE = 14.9, 20.0, 28.0, 31.4  # its two string courses, the band of fans, the top of the cornice
ARCH = 9.1


def _delhi(M, S, fine) -> None:
    n = 12 if fine else 6
    a, b = .55, 18.75  # its faces, from the front to the back
    H = 14.2
    with wearing(M, BLANK=(K.STONE, "#9c6a50", .7)):
        _solid(M, S, shapely.box(0, -14.8, 19.3, 14.8).difference(shapely.box(-1, -4.6, 21, 4.6)).geoms[0], -1, .45, BLANK, LEVEL)
        _solid(M, S, shapely.box(0, -14.8, 19.3, 14.8).difference(shapely.box(-1, -4.6, 21, 4.6)).geoms[1], -1, .45, BLANK, LEVEL)
    arch = _arched(0, ARCH, -1, BAND2 + ARCH / 2, n)
    at = lambda g, x: shapely.affinity.translate(g, x, 0)
    for p, q in (((a, -H), (a, H)), ((b, H), (b, -H))):  # its two great faces
        W = Wall(M, S, p, q)
        c = W.L / 2
        W.plate(shapely.box(0, 0, W.L, FRIEZE).difference(at(arch, c)), 0, -1.2, BLANK)
        for k, (r0, r1, z) in enumerate(((0, .62, .34), (.62, 1.25, .20))):  # the arch in two steps
            g = _ring(c, BAND2, ARCH / 2 + r0, ARCH / 2 + r1, n)
            W.plate(g, z, 0, TRIM)
        W.plate(shapely.Polygon([(c - .62, BAND2 + 4.35), (c + .62, BAND2 + 4.35), (c + .85, FRIEZE - .25), (c - .85, FRIEZE - .25)]), .72, 0, TRIM)
        for s in (-1, 1):
            X = lambda v, w: sorted((c + s * v, c + s * w))
            pier(W, X, s, c, fine)
        W.box(c - 6.65, c + 6.65, FRIEZE - .55, FRIEZE - .15, 0, .42, TRIM)
    for p, q in (((b, -H), (a, -H)), ((a, H), (b, H))):  # and its ends, each with an arch across
        W = Wall(M, S, p, q)
        c = W.L / 2
        g = _arched(c, 5.0, -1, 13.6, n)
        W.plate(shapely.box(0, 0, W.L, FRIEZE).difference(g), 0, -1.2, BLANK)
        W.plate(_ring(c, 11.1, 2.5, 3.1, n), .22, 0, TRIM)
        W.box(c - .32, c + .32, 13.4, BAND1 - .5, 0, .45, TRIM)
        for x0, x1 in ((0, c - 2.5), (c + 2.5, W.L)):
            W.box(x0, x1, 10.7, 11.1, 0, .25, TRIM)
        for x0, x1 in ((1.0, 4.9), (W.L - 4.9, W.L - 1.0)):
            W.plate(shapely.box(x0, .4, x1, 22.6), .30, 0, BLANK)
            W.box(x0 - .1, x1 + .1, 22.6, 23.0, 0, .45, TRIM, top=.1)
            _bands(W, x0, x1, .30, fine)
        W.plate(shapely.box(c - 3.2, 16.4, c + 3.2, 25.6).difference(shapely.box(c - 2.6, 17, c + 2.6, 25)), .22, 0, TRIM)
        if fine:
            W.plate(shapely.box(c - 1.9, 17.7, c + 1.9, 24.3), .14, 0, BLANK)
        _bands(W, 0, W.L, 0, fine, (c - 2.5, c + 2.5))
    # within: the great vault and the arches to either side
    for s in (-1, 1):
        p, q = ((b - 1.2, s * ARCH / 2), (a + 1.2, s * ARCH / 2)) if s > 0 else ((a + 1.2, s * ARCH / 2), (b - 1.2, s * ARCH / 2))
        W = Wall(M, S, q, p) if (np.array(Wall(M, S, p, q).n) @ (np.array(S.w(0, 0)) - S.w(0, s))) < 0 else Wall(M, S, p, q)
        c = W.L / 2
        W.plate(shapely.box(0, 0, W.L, BAND2).difference(_arched(c, 5.0, -1, 13.6, n)), 0, -.5, BLANK)
        W.box(0, W.L, BAND2 - .75, BAND2 - .3, 0, .22, TRIM)
        W.box(0, W.L, BAND2 - .3, BAND2, 0, .42, TRIM)
        for x0, x1 in ((0, c - 2.5), (c + 2.5, W.L)):
            W.box(x0, x1, 0, 1.6, 0, .2, TRIM, top=.12)
            W.box(x0, x1, BAND1 - .5, BAND1, 0, .2, TRIM)
        if fine:
            W.plate(shapely.box(c - 2.9, 15.5, c + 2.9, 18.6).difference(shapely.box(c - 2.6, 15.8, c + 2.6, 18.3)), .12, 0, TRIM)
        m, t = (a + b) / 2, s * (H - 1.2)
        for e in (-1, 1):
            u = m + e * 2.5
            V = Wall(M, S, (u, s * (ARCH / 2 + .5)), (u, t))
            if V.n @ (np.array(S.w(m, 0)) - S.w(u, 0)) < 0:
                V = Wall(M, S, (u, t), (u, s * (ARCH / 2 + .5)))
            V.flat(shapely.box(0, 0, V.L, 11.1), 0, BLANK)
        _barrel(M, S, (m, s * (ARCH / 2 + .5)), (m, t), 5.0, 11.1, 2.5, 8 if fine else 4)
    _barrel(M, S, (a + 1.2, 0), (b - 1.2, 0), ARCH, BAND2, ARCH / 2, 5, BLANK, 7 if fine else 0)
    # the frieze of fans between brackets, and the great ledge
    g = shapely.box(a, -H, b, H)
    for W in _walls(M, S, g):
        W.flat(shapely.box(0, FRIEZE - .05, W.L, LEDGE - .7), -.02, BLANK)
        W.box(-.12, W.L + .12, FRIEZE - .15, FRIEZE + .18, 0, .22, TRIM)
        k = round(W.L / 2.05)
        for i in range(k if fine else 0):
            x = W.L * (i + .5) / k
            for j in range(7):  # a palm leaf spread like a fan
                t = math.pi * (j + .5) / 7
                r = shapely.Polygon([(x + .16 * math.cos(t), FRIEZE + .28 + .1 * math.sin(t)), (x + .72 * math.cos(t - .16), FRIEZE + .28 + 1.0 * math.sin(t - .16)), (x + .84 * math.cos(t), FRIEZE + .28 + 1.14 * math.sin(t)), (x + .72 * math.cos(t + .16), FRIEZE + .28 + 1.0 * math.sin(t + .16))])
                W.plate(r.intersection(shapely.box(0, FRIEZE + .25, W.L, 40)), .13, -.02, TRIM)
        W.box(-.15, W.L + .15, FRIEZE + 1.5, FRIEZE + 1.78, 0, .28, TRIM)
        for i in range(k + 1 if fine else 0):  # blocks under the ledge, with square hollows between
            x = min(max(W.L * i / k, .3), W.L - .3)
            W.box(x - .32, x + .32, FRIEZE + .25, FRIEZE + 1.5, 0, .30, TRIM)
            W.box(x - .36, x + .36, FRIEZE + 1.78, LEDGE - .72, 0, 1.18, TRIM)
            W.box(x - .36, x + .36, FRIEZE + 1.45, FRIEZE + 1.8, 0, .62, TRIM)
        for i in range(k if fine else 0):
            x = W.L * (i + .5) / k
            W.box(x - .3, x + .3, LEDGE - 1.02, LEDGE - .74, .3, .9, TRIM)
    _band(M, S, g, [(0, LEDGE - .74), (1.30, LEDGE - .72), (1.30, LEDGE - .36), (1.45, LEDGE - .32), (1.58, LEDGE - .08), (1.5, LEDGE)], TRIM)
    M.level([S.w(*p) for p in _loop(g.buffer(1.45, join_style="mitre"))], S.y + LEDGE + .02, LEVEL)
    # the attic in steps, with its shallow bowl
    m = (a + b) / 2
    steps = [(13.1, 8.2, LEDGE, 34.3), (12.5, 7.7, 34.3, 36.4), (10.1, 6.6, 36.4, 41.1), (5.3, 5.2, 41.1, 41.9)]
    for v, u, y0, y1 in steps:
        q = shapely.box(m - u, -v, m + u, v)
        _solid(M, S, q, y0, y1, BLANK, LEVEL)
        if fine and v > 6:
            _band(M, S, q, [(0, y1 - .32), (.07, y1 - .3), (.07, y1 - .02), (-.3, y1 + .02)], TRIM)
    _turn(M, S, m, 0, [(3.9, 41.88), (3.85, 42.05), (3.0, 42.42), (2.2, 42.62), (2.15, 42.9), (1.7, 42.98), (.02, 43.0)], 40 if fine else 14, TRIM, crease=.5)
    for p, q in (((m - 6.6, -10.1), (m - 6.6, 10.1)), ((m + 6.6, 10.1), (m + 6.6, -10.1))):
        W = Wall(M, S, p, q)
        c = W.L / 2
        g = shapely.union_all([shapely.box(c - 4.7, 38.1, c + 4.7, 40.5), shapely.box(c - 2.5, 37.7, c + 2.5, 38.2)])
        discs = [shapely.Point(c + s * 5.8, 39.4).buffer(1.15, quad_segs=8 if fine else 3) for s in (-1, 1)]
        W.plate(g, .16, 0, TRIM)
        for d in discs:
            W.plate(d, .12, 0, TRIM)
            W.plate(d.difference(d.buffer(-.13)), .22, 0, TRIM)
        if fine:
            o.inscribe(M, W.P(0, 0)[::2], tuple(W.d), c, S.y + 38.72, 1.15, "INDIA", 6.5, .18, IRON)


def _bands(W, x0, x1, z, fine, gap=None, low=True) -> None:
    """The string courses that run round everything, and the joints of the foot."""
    for y, h, d in ((1.9, .35, .22), (2.4, .2, .12), (BAND1 - .32, .34, .22), (BAND1 + .02, .36, .42), (BAND1 - 1.0, .3, .1), (BAND2 - .28, .3, .2), (BAND2 + .02, .3, .36)):
        if not fine and d < .3 or not low and 13 < y < 16:
            continue
        spans = [(x0, x1)] if gap is None or y > 13.5 else [(x0, gap[0]), (gap[1], x1)]
        for a, b in spans:
            W.box(a - d * .8 * (a == x0), b + d * .8 * (b == x1), y, y + h, z, z + d, TRIM)


def pier(W, X, s, c, fine) -> None:
    """One of the legs on a great face: a flat strip beside the arch, a stouter one before the middle that ends in a block, a disc of stone over that."""
    x0, x1 = X(ARCH / 2 + .05, 6.6)
    W.plate(shapely.box(x0, 0, x1, BAND2), .16, 0, BLANK)
    x2, x3 = X(6.62, 8.1)
    W.plate(shapely.box(x2, 0, x3, FRIEZE - .1), .34, 0, BLANK)
    a, b = X(8.1, 13.1)
    W.plate(shapely.box(a, 0, b, BAND2 + 2.3), .72, 0, BLANK)
    W.box(a - .1, b + .1, BAND2 + 2.3, BAND2 + 2.62, 0, .86, TRIM, top=.08)
    _bands(W, *X(ARCH / 2, 6.62), .16, fine, None, False)
    _bands(W, *X(6.62, 8.1), .34, fine)
    _bands(W, a, b, .72, fine)
    e0, e1 = X(13.1, 14.2)
    _bands(W, e0, e1, 0, fine)
    _frame(W, shapely.box(a + .55, BAND1 + 1.0, b - .55, BAND2 - .85), .16, .84, TRIM)
    m = (a + b) / 2
    d = shapely.Point(m, BAND2 + 4.85).buffer(1.5, quad_segs=10 if fine else 3)
    W.plate(d.difference(d.buffer(-.28)), .34, 0, TRIM)
    W.plate(d.buffer(-.5), .22, 0, TRIM)


# ------------------------------------------------------------------------------------------------ the Gateway

CHAJJA, WING, HIGH, TOP = 12.3, 17.0, 15.2, 21.0  # the eave of its wings and their top, the eave of its middle and that one's top


def _gateway_plan():
    g = [shapely.box(3.05, -21.8, 16.75, 21.8), shapely.box(1.0, -9.3, 18.8, 9.3)]
    g += [shapely.box(u0, min(s * 4.8, s * 9.3), u1, max(s * 4.8, s * 9.3)) for s in (-1, 1) for u0, u1 in ((0, 3), (16.8, 19.8))]
    return shapely.union_all(g)


def _screen(W, g, z, fine, step=.42) -> None:
    """A slab of stone pierced all over: hexagons, or what of them there is room for."""
    W.flat(g, z - .16, GLASS)
    if not fine:
        W.plate(g.buffer(-.02), z - .1, z - .12, BLANK)
        return
    x0, y0, x1, y1 = g.bounds
    n, m = max(1, round((x1 - x0) / step)), max(1, round((y1 - y0) / (step * .87)))
    a, b = (x1 - x0) / n, (y1 - y0) / m
    holes = [shapely.Point(x0 + a * (i + .5 + (j % 2) / 2), y0 + b * (j + .5)).buffer(a * .40, quad_segs=1 if step < .4 else 2) for j in range(m) for i in range(-1, n)]
    inner = g.buffer(-.06, join_style="mitre")
    W.plate(g.difference(shapely.union_all([q for h in holes if (q := h.intersection(inner)).area > .3 * h.area])), z, z - .13, TRIM)


def _eave(M, S, g, y, out, fine, step=1.0, skip=()) -> None:
    """A sloping ledge of stone slabs on a row of deep brackets."""
    _band(M, S, g, [(0, y - .12), (out, y - .52), (out, y - .38), (.1, y + .22), (0, y + .24)], TRIM)
    _band(M, S, g, [(0, y - 1.75), (.16, y - 1.72), (.16, y - 1.5), (0, y - 1.46)], TRIM)
    for W in _walls(M, S, g, .8):
        k = max(1, round(W.L / step))
        for i in range(k):
            x = W.L * (i + .5) / k
            w = .15 if fine else .22
            if fine:
                W.plate(shapely.box(x - w, y - 1.45, x + w, y - .14), out * .34, 0, TRIM)
                W.box(x - w * .85, x + w * .85, y - .98, y - .30, out * .34, out * .62, TRIM)
                W.box(x - w * .7, x + w * .7, y - .68, y - .42, out * .62, out * .84, TRIM)
            else:
                W.box(x - w, x + w, y - 1.1, y - .3, 0, out * .6, TRIM)


def _merlons(W, y, h, fine, step=.62) -> None:
    """A parapet of small pointed leaves."""
    _coping(W, 0, W.L, y - .02, y + h * .25, -.35, .06, TRIM)
    if not fine:
        return _coping(W, 0, W.L, y + h * .25, y + h * .8, -.3, 0, TRIM)
    k = max(1, round(W.L / step))
    w = W.L / k * .84
    for i in range(k):
        x, a = W.L * (i + .5) / k, y + h * .24
        g = shapely.Polygon([(x - w / 2, a), (x + w / 2, a), (x + w / 2, a + h * .35), (x + w * .28, a + h * .55), (x, a + h * .8), (x - w * .28, a + h * .55), (x - w / 2, a + h * .35)])
        W.plate(g, 0, -.24, TRIM)
        quad(W.M, [W.P(*p, -.24) for p in list(g.exterior.coords)[:-1]], tuple(-v for v in W.face), TRIM)


def _gujarat(W, x, w, spring, rise, y0, deep, fine, door=0.0) -> shapely.Geometry:
    """A pointed arch in its square frame. What it leaves open in the wall is given back; in the shallow ones a screen fills it over a door."""
    g = _pointed(x, w, y0, spring, rise, 9 if fine else 4)
    top = spring + rise
    if fine:
        r = _pointed(x, w + .7, spring - .3, spring, rise + .42, 9).difference(_pointed(x, w - .02, y0, spring, rise, 9)).intersection(shapely.box(x - w, spring - .2, x + w, 99))
        W.plate(r, .16, 0, TRIM)
        k = 15 if w > 7 else 9  # a fringe of buds under the arch
        q = np.array(g.exterior.coords)[2:-1]
        L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
        for i in range(k):
            p = [float(np.interp((i + .5) / k * L[-1], L, q[:, j])) for j in (0, 1)]
            W.plate(shapely.Point(x + (p[0] - x) * .965, spring + (p[1] - spring) * .965).buffer(.17, quad_segs=2), -.1, -.32, TRIM)
    f = shapely.box(x - w / 2 - .75, y0, x + w / 2 + .75, top + 1.0)
    W.plate(f.difference(shapely.box(x - w / 2 - .45, y0 - 1, x + w / 2 + .45, top + .7)), .22, 0, TRIM)
    if fine:
        for s in (-1, 1):  # a flower in each corner over it
            c = shapely.Point(x + s * w * .36, top - .1)
            W.plate(c.buffer(.42, quad_segs=3).difference(c.buffer(.24, quad_segs=3)), .12, 0, TRIM)
            W.plate(c.buffer(.14, quad_segs=2), .16, 0, TRIM)
    if door:
        z = -deep
        d = _pointed(x, door, y0, y0 + door * 1.15, door * .72, 7)
        fr = shapely.box(x - door / 2 - .35, y0, x + door / 2 + .35, y0 + door * 2.2)
        lattice = [shapely.box(x - w / 2 + .25, y0 + 1.2, x - door / 2 - .55, y0 + door * 2.2), shapely.box(x + door / 2 + .55, y0 + 1.2, x + w / 2 - .25, y0 + door * 2.2)]
        up = g.buffer(-.28, join_style="mitre").intersection(shapely.box(x - w, y0 + door * 2.2 + .55, x + w, 99))
        lattice = [q for q in lattice if q.bounds[2] - q.bounds[0] > .3]
        W.plate(g.difference(shapely.union_all([d, up, *lattice])), z, z - 1.0, BLANK)
        W.flat(d, z - .95, GLASS)
        W.plate(fr.difference(d).difference(shapely.box(x - door / 2 - .15, y0, x + door / 2 + .15, y0 + door * 2.05)), z + .12, z, TRIM)
        W.box(x - w / 2, x + w / 2, y0 + door * 2.2 + .12, y0 + door * 2.2 + .42, z, z + .28, TRIM)
        for q in lattice:
            _screen(W, q, z - .06, fine, .34)
        a, b, c_, e = up.bounds
        bars = shapely.union_all([shapely.box(a + (c_ - a) * k / 3 - .09, b, a + (c_ - a) * k / 3 + .09, e) for k in (1, 2)] + [shapely.box(a, b + (e - b) * .5 - .09, c_, b + (e - b) * .5 + .09)]).intersection(up)
        W.plate(bars, z + .06, z - .1, TRIM)
        for q in shapely.get_parts(up.difference(bars)):
            _screen(W, q, z - .06, fine, .36)
    return g


def _bombay(M, S, fine) -> None:
    M0 = (3.05 + 16.75) / 2
    n = 9 if fine else 4
    mid_w, spring, rise = 8.2, 6.6, 4.7
    # the wings, and their ends
    for s in (-1, 1):
        for front in (True, False):
            u = 3.05 if front else 16.75
            p, q = ((u, s * 9.3), (u, s * 21.8)) if (s > 0) == front else ((u, s * 21.8), (u, s * 9.3))
            W = Wall(M, S, p, q)
            _side_wall(W, fine)
        p, q = ((3.05, s * 21.8), (16.75, s * 21.8)) if s > 0 else ((16.75, s * 21.8), (3.05, s * 21.8))
        _side_wall(Wall(M, S, p, q), fine)
        g = shapely.box(3.05, min(s * 9.3, s * 21.8), 16.75, max(s * 9.3, s * 21.8))
        _eave(M, S, g, CHAJJA, 1.35, fine, .95)
        with wearing(M, TRIM=(K.STONE, "#bf9c69", WHOLE)):
            for W in _walls(M, S, g):
                if abs(W.p[1]) < 9.4 and abs(W.q[1]) < 9.4:
                    continue
                _merlons(W, WING, .95, fine)
        M.level([S.w(*c) for c in _loop(g)], S.y + WING, LEVEL)
        _turn(M, S, M0, s * 15.6, [(5.2, WING - .02), (5.2, WING + .5), (5.0, WING + .55), (4.5, WING + 1.35), (3.4, WING + 2.1), (1.8, WING + 2.55), (.3, WING + 2.7), (.25, WING + 3.0), (.02, WING + 3.3)], 32 if fine else 12, LEVEL, crease=.7)
    # the middle: a wall with the great arch between two towers, to the land and to the sea
    core = shapely.box(1.0, -9.3, 18.8, 9.3)
    for front in (True, False):
        u = 1.0 if front else 18.8
        W = Wall(M, S, *(((u, -9.3), (u, 9.3)) if front else ((u, 9.3), (u, -9.3))))
        c = W.L / 2
        g = _gujarat(W, c, mid_w, spring, rise, 0, 0, fine)
        W.plate(shapely.box(0, -1, W.L, TOP).difference(shapely.box(c - mid_w / 2, -2, c + mid_w / 2, .01).union(g)), 0, -1.6, BLANK)
        _frame(W, shapely.box(c - 5.6, TOP - 4.3, c + 5.6, TOP - 1.2), .25, .14, TRIM)
        if fine:
            _screenless(W, c, fine)
        _merlons(W, TOP, 1.0, fine)
        W.box(0, W.L, TOP - .75, TOP - .45, 0, .14, TRIM)
        W.box(c - 5.0, c + 5.0, HIGH + .55, HIGH + .85, 0, .18, TRIM)
    for s in (-1, 1):
        W = Wall(M, S, *(((1.0, 9.3), (18.8, 9.3)) if s > 0 else ((18.8, -9.3), (1.0, -9.3))))
        W.flat(shapely.box(0, WING - .1, W.L, TOP), 0, BLANK)
        W.flat(shapely.union_all([shapely.box(0, -1, 2.1, WING), shapely.box(W.L - 2.1, -1, W.L, WING)]), 0, BLANK)
        _merlons(W, TOP, 1.0, fine)
        _frame(W, shapely.box(3.2, WING + 1.0, W.L - 3.2, TOP - 1.0), .2, .12, TRIM)
    _eave(M, S, core, HIGH, 1.6, fine, 1.0)
    M.level([S.w(*c) for c in _loop(core)], S.y + TOP - .05, LEVEL)
    _turn(M, S, M0, 0, [(6.4, TOP - .08), (6.4, TOP + .35), (6.1, TOP + .4), (5.2, TOP + 1.0), (3.6, TOP + 1.55), (1.6, TOP + 1.8), (.02, TOP + 1.85)], 36 if fine else 12, LEVEL, crease=.7)
    # the passage through it, and the arches that open on the halls at either hand
    for s in (-1, 1):
        a, b = (2.6, s * mid_w / 2), (17.2, s * mid_w / 2)
        W = Wall(M, S, a, b)
        if W.n @ (np.array(S.w(5, 0)) - S.w(5, s)) < 0:
            W = Wall(M, S, b, a)
        W.plate(shapely.box(0, -1, W.L, spring + .05).difference(_pointed(W.L / 2, 5.0, -1, 3.6, 2.4, n)), 0, -1.2, BLANK)
        W.flat(_pointed(W.L / 2, 5.2, -1, 3.6, 2.5, n), -1.18, GLASS)
        W.box(0, W.L, spring - .45, spring - .1, 0, .2, TRIM)
    _barrel(M, S, (2.55, 0), (17.25, 0), mid_w, spring, rise, n, BLANK, 0, True)
    for s in (-1, 1):
        for u, t in ((2.35, 1), (17.45, -1)):
            _tower(M, S, u, s * 7.05, fine)


def _screenless(W, c, fine) -> None:
    """The long panel over the great arch, with a small arcade under it."""
    k = 11
    for i in range(k):
        x = c - 5.15 + 10.3 * (i + .5) / k
        g = _pointed(x, .62, TOP - 3.9, TOP - 2.6, .55, 5)
        W.plate(g.buffer(.1, join_style="mitre").difference(g), .10, 0, TRIM)
        W.flat(g, .02, LEVEL)


def _side_wall(W, fine) -> None:
    """One bay of the wings: a tall arch in a frame, a screen in it over a small door."""
    c = W.L / 2
    g = _gujarat(W, c, 4.7, 6.5, 2.9, .0, 1.1, fine, 1.9)
    W.plate(shapely.box(0, -1, W.L, WING).difference(g), 0, -1.15, BLANK)
    for y, h, d in ((0, .75, .35), (.75, .25, .2), (3.6, .22, .12), (6.4, .22, .12), (9.0, .2, .1)):
        for x0, x1 in ((-.02, c - 3.12), (c + 3.12, W.L + .02)):
            if fine or d > .3:
                W.box(x0, x1, y if y else -1, y + h, 0, d, TRIM)
    for x0, x1 in ((.7, c - 3.7), (c + 3.7, W.L - .7)):  # blind niches beside it
        if fine and x1 - x0 > .9:
            for y0, y1 in ((1.3, 3.3), (4.1, 6.1), (6.9, 8.7)):
                q = _pointed((x0 + x1) / 2, min(x1 - x0, 1.5), y0, y1 - .7, .6, 5)
                W.plate(q.buffer(.12, join_style="mitre").difference(q), .12, 0, TRIM)
    _frame(W, shapely.box(1.0, CHAJJA + 1.1, W.L - 1.0, WING - 1.15), .2, .12, TRIM)
    if fine:
        k = round((W.L - 3) / 1.25)
        for i in range(k):
            x = 1.5 + (W.L - 3) * (i + .5) / k
            d = shapely.Polygon([(x - .42, CHAJJA + 2.3), (x, CHAJJA + 1.65), (x + .42, CHAJJA + 2.3), (x, CHAJJA + 2.95)])
            W.plate(d.difference(d.buffer(-.13, join_style="mitre")), .09, 0, TRIM)
    W.box(0, W.L, WING - .7, WING - .42, 0, .13, TRIM)


def _tower(M, S, u, v, fine) -> None:
    """One of the four: a shaft of many rings with eight sides, through both eaves, and a kiosk with a ribbed cap on it."""
    r = 2.05
    n = 8
    g = _gon(u, v, r, n)
    _solid(M, S, g, -1, TOP + .3, BLANK, LEVEL)
    rings = [(-.9, 1.7, .26), (.8, .3, .16), (1.15, .1, .06), (2.6, .16, .08), (3.05, .1, .06), (3.45, .3, .15), (5.3, .14, .08), (5.75, .1, .06), (6.2, .34, .16), (8.4, .14, .08), (8.85, .1, .06), (9.3, .3, .15), (11.2, .14, .08), (12.1, .3, .16), (16.7, .26, .14), (18.6, .16, .08), (TOP - .5, .45, .24)]
    for y, h, d in rings if fine else [q for q in rings if q[2] > .155]:
        _band(M, S, g, [(0, y), (d, y + h * .15), (d, y + h * .75), (0, y + h)], TRIM)
    if fine:
        for W in _walls(M, S, g):
            for y0, y1 in ((1.3, 2.4), (3.95, 5.15), (6.8, 8.2), (9.8, 11.0), (17.2, 18.4), (19.0, 20.2)):
                q = _pointed(W.L / 2, W.L * .56, y0, y1 - .42, .36, 4)
                W.plate(q.buffer(.09, join_style="mitre").difference(q), .09, 0, TRIM)
    _band(M, S, g, [(0, HIGH - .12), (1.55, HIGH - .52), (1.55, HIGH - .38), (.1, HIGH + .22), (0, HIGH + .24)], TRIM)
    _band(M, S, g, [(0, HIGH - 1.75), (.16, HIGH - 1.72), (.16, HIGH - 1.5), (0, HIGH - 1.46)], TRIM)
    for W in _walls(M, S, g) if fine else ():
        for x in (W.L * .25, W.L * .75):
            W.plate(shapely.box(x - .15, HIGH - 1.45, x + .15, HIGH - .14), .5, 0, TRIM)
            W.box(x - .13, x + .13, HIGH - .98, HIGH - .30, .5, .95, TRIM)
    h = _gon(u, v, 1.5, n)
    _band(M, S, g, [(0, TOP + .0), (.35, TOP + .1), (.35, TOP + .3), (-.6, TOP + .42)], TRIM)
    for W in _walls(M, S, h):
        q = _pointed(W.L / 2, W.L * .58, TOP + .7, TOP + 1.75, .45, 5)
        W.plate(shapely.box(0, TOP + .2, W.L, TOP + 2.75).difference(q), 0, -.25, BLANK)
        W.flat(q, -.22, GLASS)
        if fine:
            W.plate(q.buffer(.09, join_style="mitre").difference(q), .07, 0, TRIM)
            W.box(0, W.L, TOP + .5, TOP + .66, 0, .1, TRIM)
    _band(M, S, h, [(0, TOP + 2.35), (.40, TOP + 2.28), (.40, TOP + 2.38), (0, TOP + 2.66)], TRIM)
    y = TOP + 2.75
    _turn(M, S, u, v, [(1.36, y - .15), (1.44, y + .15), (1.40, y + .5), (1.22, y + .95), (.92, y + 1.35), (.52, y + 1.7), (.4, y + 1.78)], 32 if fine else 8, TRIM, crease=1.2, lobes=16 if fine else 0, depth=.08)
    _turn(M, S, u, v, [(.4, y + 1.70), (.5, y + 1.8), (.18, y + 1.92), (.26, y + 2.05), (.09, y + 2.16), (.12, y + 2.26), (.02, y + 2.65)], 10 if fine else 5, TRIM, crease=1.2)


# ------------------------------------------------------------------------------------------------ the palace of the winds

FOOT = 5.2  # what stands on the street, under the first row of bays
FLOORS = [(FOOT, 4.7, 13), (9.9, 4.4, 13), (14.3, 4.1, 9), (18.4, 3.7, 7), (22.1, 2.9, 3)]  # where a storey begins, how high it is, how many bays
BAY = 3.08
FACE = 1.6  # how far behind the front line its wall stands


def _winds(M, S, fine) -> None:
    _city_palace(M, S, fine)
    W = Wall(M, S, (FACE - .3, -13 * BAY / 2), (FACE - .3, 13 * BAY / 2))
    _street(W, fine)
    for k, (y, h, n) in enumerate(FLOORS):
        w = n * BAY
        deep = 9.0 if k < 2 else 4.4
        back = Wall(M, S, (FACE + deep, w / 2), (FACE + deep, -w / 2))
        F = Wall(M, S, (FACE, -w / 2), (FACE, w / 2))
        F.flat(shapely.box(0, y, F.L, y + h), 0, BLANK)
        back.plate(shapely.box(0, y, w, y + h).difference(shapely.union_all([_arched(BAY * (i + .5), 1.2, y + .6, y + h - .9, 5) for i in range(n)])), 0, -.4, BLANK)
        back.flat(shapely.union_all([_arched(BAY * (i + .5), 1.2, y + .6, y + h - .9, 5) for i in range(n)]), -.38, GLASS)
        for s in (-1, 1):
            E = Wall(M, S, *(((FACE, w / 2), (FACE + deep, w / 2)) if s > 0 else ((FACE + deep, -w / 2), (FACE, -w / 2))))
            hole = [_arched(E.L * (i + .5) / 3, .8, y + 1.1, y + h - 1.2, 5) for i in range(3)]
            E.plate(shapely.box(0, y, E.L, y + h).difference(shapely.union_all(hole)), 0, -.3, BLANK)
            E.flat(shapely.union_all(hole), -.28, GLASS)
            E.box(0, E.L, y + h - .3, y + h - .1, 0, .16, TRIM)
        g = shapely.box(FACE, -w / 2, FACE + deep, w / 2)
        M.level([S.w(*p) for p in _loop(g)], S.y + y + h, LEVEL)
        above = FLOORS[k + 1][2] if k < 4 else 0
        F.box(0, F.L, y + h - .16, y + h + .02, 0, .22, TRIM)
        for i in range(n):
            free = abs(i - (n - 1) / 2) > above / 2  # nothing stands on it: it has a dome of its own
            if k == 4:
                _crown_bay(M, S, F, BAY * (i + .5), y, h, i == 1, fine)
            else:
                _jharokha(M, S, F, BAY * (i + .5), y, h, free, fine, k)
        for i in range(n + 1):
            _between(F, BAY * i, y, h, n, fine)
        if above:
            for s in (-1, 1):  # the parapet of the terrace left and right of the next storey
                v0, v1 = sorted((s * above * BAY / 2, s * w / 2))
                if v1 - v0 > .5:
                    R = Wall(M, S, (FACE + deep - .1, v1), (FACE + deep - .1, v0))
                    _coping(R, 0, R.L, y + h, y + h + .9, -.25, 0)


def _between(F, x, y, h, n, fine) -> None:
    """The narrow strip of wall between two bays: a small pierced window over another, in white lines."""
    e = x < .1 or x > F.L - .1
    if not fine:
        return
    x = min(max(x, .16), F.L - .16)
    if e:
        F.box(x - .16, x + .16, y, y + h, 0, .14, BLANK)
        F.box(x - .05, x + .05, y + .2, y + h - .3, .14, .17, TRIM)
        return
    for a, b in ((y + h * .30, y + h * .52), (y + h * .60, y + h * .78)):
        g = _arched(x, .34, a, b, 4)
        F.plate(g.buffer(.07, join_style="mitre").difference(g), .07, 0, TRIM)
        F.flat(g, .02, GLASS)
    F.box(x - .24, x + .24, y + h * .55, y + h * .57, 0, .1, TRIM)
    F.box(x - .2, x + .2, y + .12, y + h * .22, 0, .08, BLANK)


def _pane(W, x, w, a, b, fine, z=0.0, bars=(2, 4)) -> None:
    """A window no bigger than a face: dark, behind a grille, in a white line."""
    g = _arched(x, w, a, b, 5 if fine else 2)
    if not fine:
        W.flat(g, z + .03, GLASS)
        return
    W.plate(g.buffer(.055, join_style="mitre").difference(g), z + .05, z, TRIM)
    W.flat(g, z - .10, GLASS)
    for i in range(1, bars[0]):
        t = x - w / 2 + w * i / bars[0]
        W.flat(shapely.box(t - .016, a, t + .016, b - .04), z - .05, PITCHED)
    for j in range(1, bars[1]):
        t = a + (b - w * .4 - a) * j / bars[1]
        W.flat(shapely.box(x - w / 2, t - .016, x + w / 2, t + .016), z - .045, PITCHED)


def _jharokha(M, S, F, x, y, h, free, fine, k) -> None:
    """A bay of half an octagon: a drawn parapet, a small arched window in each face and smaller ones over it, an eave, and a rounded roof with a spike."""
    out, a, b = 1.32, 1.26, .62  # how far it comes forward, half its breadth at the wall and in front
    at = lambda s, z: (FACE - z, x - F.L / 2 + s)
    plan = [at(-a, 0), at(-a, .34), at(-b, out), at(b, out), at(a, .34), at(a, 0)]
    y0, y1 = y + .1, y + h - (.75 if not free else .95)
    # it swells out of the wall on a carved foot
    low = [at(p * .62, q * .35) for p, q in ((-a, 0), (-a, .34), (-b, out), (b, out), (a, .34), (a, 0))]
    _frustum(M, S, low, y0 - (.75 if k == 0 else .22), plan, y0, BLANK)
    walls = [Wall(M, S, p, q) for p, q in zip(plan[1:4], plan[2:5])]
    sides = [Wall(M, S, p, q) for p, q in ((plan[0], plan[1]), (plan[4], plan[5]))]
    H = y1 - y0
    for W in sides:
        W.flat(shapely.box(0, y0, W.L, y1), 0, BLANK)
    for W in walls:
        L, c = W.L, W.L / 2
        wide = L > 1.1
        w = .56 if wide else .46
        wins = [(c, w, y0 + H * .31, y0 + H * .68)] + ([(c + s * .43, .17, y0 + H * .33, y0 + H * .60) for s in (-1, 1)] if wide else [])
        wins += [(c + s * L * .24, L * .27, y0 + H * .76, y0 + H * .93) for s in (-1, 1)]
        face = shapely.box(0, y0, L, y1)
        if fine:
            W.plate(face.difference(shapely.union_all([_arched(q[0], q[1], q[2], q[3], 5) for q in wins])), 0, -.12, BLANK)
        else:
            W.flat(face, 0, BLANK)
        for i, (p, q, r, s) in enumerate(wins):
            _pane(W, p, q, r, s, fine and (i == 0 or i >= len(wins) - 2), 0, (2, 4) if i == 0 else (2, 2)) if i == 0 or i >= len(wins) - 2 or fine else None
        if fine:  # the parapet, drawn with white lines
            _frame(W, shapely.box(.07, y0 + H * .05, L - .07, y0 + H * .25), .035, .03, TRIM)
            m = shapely.Point(c, y0 + H * .15).buffer(H * .055, quad_segs=2)
            W.flat(m.difference(m.buffer(-.04)), .02, TRIM)
            for e in ((c - L * .28, c + L * .28) if wide else ()):
                m = shapely.Polygon([(e - .11, y0 + H * .15), (e, y0 + H * .09), (e + .11, y0 + H * .15), (e, y0 + H * .21)])
                W.flat(m.difference(m.buffer(-.035)), .02, TRIM)
            for t in (0.0, L):
                W.box(t - .045, t + .045, y0 + H * .28, y0 + H * .72, 0, .05, BLANK)
    rim = lambda d, y_: [(*(w := S.w(*at(p * (1 + d / 1.1), q + d * (q > 0) * (1 if q > .5 else .8))))[:1], S.y + y_, w[1]) for p, q in ((-a, 0), (-a, .34), (-b, out), (b, out), (a, .34), (a, 0))]
    c = np.array([*S.w(*at(0, .3))])

    def skirt(d0, ya, d1, yb, kind, up=1.0):
        A, B = rim(d0, ya), rim(d1, yb)
        for i in range(5):
            m = np.mean([(q[0], q[2]) for q in (A[i], A[i + 1])], 0) - c
            quad(M, [A[i], A[i + 1], B[i + 1], B[i]], (m[0] * .3, up, m[1] * .3) if up else (m[0], 0, m[1]), kind)
    skirt(0, y0 + H * .27, .10, y0 + H * .28, TRIM, -1)
    skirt(.10, y0 + H * .28, .10, y0 + H * .30, TRIM, 0)
    skirt(.10, y0 + H * .30, 0, y0 + H * .305, TRIM)
    if fine:
        skirt(0, y0 + H * .72, .06, y0 + H * .725, TRIM, -1)
        skirt(.06, y0 + H * .725, 0, y0 + H * .745, TRIM)
    skirt(0, y1 - .02, .32, y1 - .14, SHEET, -1)  # the eave
    skirt(.32, y1 - .14, .32, y1 - .08, TRIM, 0)
    skirt(.32, y1 - .08, -.04, y1 + .14, PITCHED)
    _shell(M, S, at, a, b, out, y1 + .1, .95 if free else .60, fine)
    if free or k in (1, 3):
        _spike(M, S, *at(0, .52), y1 + (.98 if free else .63), .95 if free else .5, fine)


def _shell(M, S, at, a, b, out, y, h, fine) -> None:
    """The bay's roof: a quarter of a dome with ribs, that leans on the wall."""
    n, m = (15, 7) if fine else (6, 3)
    t = np.linspace(-math.pi / 2, math.pi / 2, n)
    f = np.linspace(0, 1, m)
    P = np.zeros((m, n, 3))
    for i, g in enumerate(f):
        r = math.cos(g * math.pi / 2 * .97) ** .62
        up = y + h * math.sin(g * math.pi / 2) ** 1.1
        k = 1 - .035 * (np.arange(n) % 2) * fine
        for j in range(n):
            w = S.w(*at(math.sin(t[j]) * a * 1.0 * r * k[j], max(math.cos(t[j]), 0) * (out - .04) * r * k[j]))
            P[i, j] = w[0], S.y + up, w[1]
    c = np.array([S.w(*at(0, .1))[0], S.y + y - .3, S.w(*at(0, .1))[1]])
    for i in range(m - 1):
        for j in range(n - 1):
            o.pane(M, [P[i, j], P[i, j + 1], P[i + 1, j + 1], P[i + 1, j]], PITCHED, c)


def _spike(M, S, u, v, y, h, fine) -> None:
    _turn(M, S, u, v, [(.13, y - .1), (.17, y + h * .10), (.06, y + h * .22), (.12, y + h * .36), (.05, y + h * .48), (.08, y + h * .58), (.012, y + h)], 7 if fine else 4, GILT, crease=1.4)


def _crown_bay(M, S, F, x, y, h, mid, fine) -> None:
    """The three at the very top: an arch in a frame with a bent roof like a hut's, and three spikes."""
    w = BAY * .94
    W = Wall(M, S, (FACE - .55, x - F.L / 2 - w / 2), (FACE - .55, x - F.L / 2 + w / 2))
    c, t = w / 2, y + h - .9
    g = _cusps(c, 1.25, y + .75, y + 2.05, 5 if fine else 3)
    side = [_arched(c + s * 1.03, .34, y + .85, y + 1.75, 4) for s in (-1, 1)]
    W.plate(shapely.box(0, y, w, t).difference(shapely.union_all([g, *side])), 0, -.4, BLANK)
    W.flat(shapely.union_all([g, *side]), -.3, GLASS)
    if fine:
        for q in (g, *side):
            W.plate(q.buffer(.07, join_style="mitre").difference(q), .06, 0, TRIM)
        for i in range(1, 5):
            W.box(c - .6, c + .6, y + .75 + .2 * i, y + .78 + .2 * i, -.28, -.2, PITCHED)
        for i in range(1, 4):
            W.box(c - .62 + .31 * i - .015, c - .62 + .31 * i + .015, y + .75, y + 1.75, -.28, -.18, PITCHED)
        _frame(W, shapely.box(.12, y + .12, w - .12, y + .6), .04, .04, TRIM)
        for i in range(5):
            m = shapely.Point(w * (i + .5) / 5, y + .36).buffer(.13, quad_segs=2)
            W.flat(m.difference(m.buffer(-.04)), .02, TRIM)
    for s, E in ((-1, Wall(M, S, (FACE, x - F.L / 2 - w / 2), (FACE - .55, x - F.L / 2 - w / 2))), (1, Wall(M, S, (FACE - .55, x - F.L / 2 + w / 2), (FACE, x - F.L / 2 + w / 2)))):
        E.flat(shapely.box(0, y, E.L, t), 0, BLANK)
    # its roof: bent both ways, the corners drawn down
    n, m = (13, 7) if fine else (5, 3)
    H = 1.35 if mid else 1.1
    P = np.zeros((m, n, 3))
    for i, f in enumerate(np.linspace(-1, 1, m)):
        for j, e in enumerate(np.linspace(-1, 1, n)):
            q = S.w(FACE + .8 + f * 1.75, x - F.L / 2 + e * (w / 2 + .22))
            up = t - .18 + H * math.cos(e * 1.38) ** .8 * (.45 + .55 * math.cos(f * 1.45) ** .7)
            P[i, j] = q[0], S.y + (min(up, y + h - .14) if f > 0 else up), q[1]
    c0 = P.mean((0, 1)) - (0, 2.5, 0)
    for i in range(m - 1):
        for j in range(n - 1):
            q = [P[i, j], P[i, j + 1], P[i + 1, j + 1], P[i + 1, j]]
            o.pane(M, q, PITCHED, c0)
            o.pane(M, [p - (0, .1, 0) for p in q], SHEET, c0 + (0, 30, 0))
    for line in (P[0], P[-1], P[:, 0], P[:, -1]):
        for p, q in zip(line, line[1:]):
            o.pane(M, [p, q, q - (0, .1, 0), p - (0, .1, 0)], TRIM, P.mean((0, 1)))
    W.flat(shapely.Polygon([(0, t), (w, t), *[(c + e * w / 2, t - .22 + H * math.cos(e * 1.38) ** .8 * .62) for e in np.linspace(.9, -.9, 9)]]), 0, BLANK)
    for e in (-.5, 0, .5):
        _spike(M, S, FACE - .35, x - F.L / 2 + e * w / 2, t - .22 + H * math.cos(e * 1.38) ** .8 * .82, .95 if not e else .6, fine)


def _street(W, fine) -> None:
    """The foot of it: blind arches drawn in white on pink, a row of little dark windows, and shops shut with old doors."""
    n = 13
    w = W.L / n
    holes = [_cusps(w * (i + .5), 1.5, -.5, 2.9, 5 if fine else 3) for i in range(n) if i % 2 == 0]
    small = [_arched(w * (i + .5) + e, .42, 3.55, 4.25, 4) for i in range(n) for e in (-.72, 0, .72)]
    W.plate(shapely.box(0, -1, W.L, FOOT).difference(shapely.union_all(holes + small)), 0, -.5, BLANK)
    W.flat(shapely.union_all(holes), -.45, TIMBER)
    W.flat(shapely.union_all(small), -.3, GLASS)
    for s, E in ((-1, Wall(W.M, W.S, (FACE + .1, -W.L / 2), (FACE - .3, -W.L / 2))), (1, Wall(W.M, W.S, (FACE - .3, W.L / 2), (FACE + .1, W.L / 2)))):
        E.flat(shapely.box(0, -1, E.L, FOOT), 0, BLANK)
    W.box(0, W.L, FOOT - .02, FOOT + .02, -.32, 0, LEVEL)
    W.box(0, W.L, 3.1, 3.24, 0, .16, TRIM)
    for i in range(n if fine else 0):
        x = w * (i + .5)
        g = _cusps(x, 1.5, -.5, 2.9, 5)
        _frame(W, shapely.box(x - 1.15, .1, x + 1.15, 3.0), .06, .05, TRIM)
        W.plate(g.buffer(.09, join_style="mitre").difference(g).intersection(shapely.box(0, 0, W.L, 9)), .06, 0, TRIM)
    if fine:
        for g in small:
            W.plate(g.buffer(.06, join_style="mitre").difference(g), .05, 0, TRIM)


def _city_palace(M, S, fine) -> None:
    """The rest: ranges of two storeys, washed pink, round two courts."""
    whole = shapely.Polygon(PALACE)
    ring = whole.difference(shapely.union_all(COURTS))
    high = 9.8
    _deck(M, S, ring, high, LEVEL)
    outer = [(W, True) for W in _walls(M, S, whole)]
    inner = []
    for g in COURTS:
        p = _loop(g)[::-1]
        for a, b in zip(p, p[1:] + p[:1]):
            inner.append((Wall(M, S, a, b), False))
    for W, out in outer + inner:
        n = max(1, round(W.L / 3.1))
        w = W.L / n
        street = out and W.n @ S.e < -.9 and W.p[0] < 2
        hidden = lambda x: street and abs(W.p[1] + (W.q[1] - W.p[1]) * x / W.L) < 13 * BAY / 2 + .2
        xs = [w * (i + .5) for i in range(n) if not hidden(w * i) and not hidden(w * (i + 1))]
        holes = [_arched(x, 1.0, 5.6, 7.9, 5) for x in xs] + [_cusps(x, 1.7, -.5, 3.0, 3) if not out or street else _arched(x, .9, 1.4, 3.1, 4) for x in xs]
        face = shapely.box(0, -1, W.L, high)
        if holes and (fine or street):
            g = shapely.union_all(holes)
            W.plate(face.difference(g), 0, -.45, BLANK)
            W.flat(g, -.42, GLASS if not street else SHEET)
            for x in xs if fine and (street or not out) else ():
                q = _arched(x, 1.0, 5.6, 7.9, 5)
                W.plate(q.buffer(.09, join_style="mitre").difference(q), .06, 0, TRIM)
                _frame(W, shapely.box(x - 1.2, 5.0, x + 1.2, 8.5), .06, .05, TRIM)
        else:
            W.flat(face, 0, BLANK)
        for a, b in ([(0, W.L)] if not street else [(0, 31 - 13 * BAY / 2 - .1), (31 + 13 * BAY / 2 + .1, W.L)] if W.p[1] > W.q[1] else [(0, 42.9 - 13 * BAY / 2 - .1), (42.9 + 13 * BAY / 2 + .1, W.L)]):
            W.box(a, b, 4.3, 4.5, 0, .2, TRIM)
            W.box(a, b, high - .95, high - .8, 0, .75, TRIM, top=.05)
            _coping(W, a, b, high - .05, high + .85, -.3, 0)
            _coping(W, a, b, high + .85, high + .95, -.35, .05, TRIM)


def raise_(M, S, fine: bool) -> None:
    n = S.style["name"]
    (_delhi if n == GATE else _bombay if n == WAY else _winds)(M, S, fine)

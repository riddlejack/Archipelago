"""Milan's cathedral, the one great Gothic church of white marble: five aisles under terraces instead of a steep roof, a front as broad as it is high with
five doors, and a needle with a saint on it over every buttress. The masons' tools are gothic.py's. Its plan is the map's outline, its bays are the needles
that the map has; heights are the building's known ones."""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import kit as K
from . import ornament as o
from .gothic import BLANK, GILT, GLASS, LEVEL, SHEET, TIMBER, TRIM, Scheme, Wall, _box, _flyer, _slope, blind, cusped, gablet, lancet, pinnacle, quad, rib, saint, window, wearing

NAVE, INNER, OUTER, WIDE = 9.6, 18.9, 27.5, 30.5  # half breadths: of the nave, with the inner aisles, with the outer ones, with the buttresses
LOW, MIDDLE, HIGH, PEAK = 27.5, 35.5, 46.5, 56.5  # the walls of outer aisles, inner aisles and nave; the front's top
BAYS = [3.2, 12.7, 22.3, 31.9, 41.5, 51.1, 60.7, 70.3, 78.6]
CROSS = 99.2, 20.6, 40.6  # the transept: its middle, half its breadth, its reach
EAST = 139.4
APSE = [(EAST, 22.6), (142.4, 19.8), (152.2, 9.9), (153.2, 7.3)]


def scheme(parts: list, at: float, style: dict) -> Scheme | None:
    """Where it stands and which way it looks, off the outline of its ground floor and the roof of its nave."""
    g = max((q for _, q in parts), key=lambda q: q.area)
    d, L, _ = _box(g)
    if L < 140:
        return None
    e = d if d[0] > 0 else -d
    s = np.array([-e[1], e[0]])
    nave = max((q for _, q in parts if _box(q)[1] > 3 * _box(q)[2] and q.area > 800), key=lambda q: q.area, default=g)
    X, N = np.asarray(g.exterior.coords)[:, :2], np.asarray(nave.exterior.coords)[:, :2]
    c = e * (X @ e).min() + s * ((N @ s).min() + (N @ s).max()) / 2
    return Scheme(c, e, at, EAST, NAVE, HIGH, HIGH + 2.4, [(WIDE, LOW), (INNER, MIDDLE)], (*CROSS[:2], CROSS[2], CROSS[2]), [], WIDE, 6.0, square=True, style=style)


def _needle(M, S, u, v, y, h, w=1.25, fine=True, turn=0.0) -> None:
    """A shaft in panels, gables round its head, a spike with leaves, and somebody standing on its tip."""
    pinnacle(M, S, u, v, w, y, h, shaft=.46, leaves=3 if fine else 0, turn=turn)
    c, top = S.w(u, v), S.y + y + h
    o.lathe(M, c, [(.10, top - .5), (.34, top - .2), (.34, top), (.20, top + .1)], 6, TRIM)
    if fine:
        saint(M, c, top + .05, 1.9, np.array(c) - np.array(S.w(CROSS[0], 0)) + 1e-3, int(u * 3 + v), "t")
    else:
        o.lathe(M, c, [(.22, top + .1), (.18, top + 1.4), (0, top + 1.9)], 5, TRIM)


def _crest(W: Wall, x0, x1, y0, y1, high=2.3, step=1.35, z=.1) -> None:
    """The edge of a terrace, level or raking: pierced gables side by side with a spike on each, like lace against the sky."""
    n = max(1, round((x1 - x0) / step))
    b = (x1 - x0) / n
    for i in range(0, n, 6):
        solid, holes = [], []
        for j in range(i, min(i + 6, n)):
            x, y = x0 + b * (j + .5), y0 + (y1 - y0) * (j + .5) / n
            lift = (y1 - y0) / n * .5
            solid += [shapely.Polygon([(x - b / 2, y - .5 - abs(lift)), (x + b / 2, y - .5 - abs(lift)), (x + b / 2, y + lift + high * .42), (x + b * .10, y + high * .86), (x, y + high * 1.15), (x - b * .10, y + high * .86), (x - b / 2, y - lift + high * .42)])]
            holes += [cusped(x, b * .30, y + .12, y + high * .72)]
        W.plate(shapely.union_all(solid).difference(shapely.union_all(holes)), z + .10, z - .10, TRIM)


def _panels(W: Wall, x0, x1, y0, y1, z=0.0, fine=True) -> None:
    """Tall blind lights over all that is not a window: no stretch of it is a plain wall."""
    if fine and x1 - x0 > .7 and y1 - y0 > 2:
        blind(W, x0, x1, y0, y1, z, .82, .24)


def _bay(M, S, p, q, y0, y1, w, a, b, many=3, fine=True, crest=2.3, deep=.8, foot=True) -> Wall:
    """One bay of wall with one window, a moulded foot, panels beside and under the window, and the lace on top."""
    W = Wall(M, S, p, q)
    x = W.L / 2
    if w:
        W.plate(shapely.box(0, y0, W.L, y1).difference(lancet(x, w, a, b)), 0, -deep, BLANK)
        window(W, x, w, a, b, many, deep, hood=fine)
        gablet(W, x, w * .62, b - w * .36, w * .75, 0, .3, 3 if fine else 0)
        _panels(W, .1, x - w / 2 - .35, max(y0, 0) + 3, b - w, 0, fine)
        _panels(W, x + w / 2 + .35, W.L - .1, max(y0, 0) + 3, b - w, 0, fine)
        _panels(W, x - w / 2, x + w / 2, max(y0, 0) + 2.4, a - .7, 0, fine)
        for a0, b0 in ((.1, x - w * .62 - .5), (x + w * .62 + .5, W.L - .1)):
            _panels(W, a0, b0, b - w + .2, y1 - 1.2, 0, fine)
        _panels(W, x - w * .62 - .5, x + w * .62 + .5, b + w * 1.05, y1 - 1.2, 0, fine)
    else:
        W.plate(shapely.box(0, y0, W.L, y1), 0, 0, BLANK)
        _panels(W, .1, W.L - .1, max(y0, 0) + 3, y1 - 2, 0, fine)
    if foot:
        W.ledge(2.2, .5, .35)
        W.box(0, W.L, y0, 1.1, 0, .30, TRIM, top=.12)
    W.ledge(y1, .6, .5)
    if fine:
        for t in np.arange(.4, W.L - .2, .8):  # little arches hang under the ledge
            W.box(t - .13, t + .13, y1 - 1.05, y1 - .6, 0, .22, TRIM)
    if crest:
        _crest(W, 0, W.L, y1 + .3, y1 + .3, crest, 1.35 if fine else 4.0)
    return W


def _buttress(M, S, u, v, way, y1, tip, reach=3.0, thick=2.3, fine=True) -> None:
    """A pier out from the wall at (u, v): panels and saints under canopies on its face, two steps in, a needle on top."""
    way = np.array(way, float) / math.hypot(*way)
    side = np.array([-way[1], way[0]])
    q = np.array([u, v])
    for k, (a, b, r, t) in enumerate(((S.low, y1 * .40, reach, thick), (y1 * .40, y1 * .78, reach - .35, thick - .15), (y1 * .78, y1 + 1.2, reach - .75, thick - .35))):
        A, B = q + way * r - side * t / 2, q + way * r + side * t / 2
        W = Wall(M, S, A, B)
        if W.n @ (S.e * way[0] + np.array([-S.e[1], S.e[0]]) * way[1]) < 0:
            W = Wall(M, S, B, A)
        W.box(0, t, a, b, -r, 0, BLANK)
        W.box(-.12, t + .12, b - .3, b, -r, .16, TRIM, top=.22)
        if not fine:
            continue
        if b - max(a, 0) > 5:
            _panels(W, .12, t - .12, max(a, 0) + (2.6 if not k else .8), b - 1.0)
        if k < 2:  # a saint on a bracket, and the canopy over them
            y = b - 5.2
            c = W.P(t / 2, 0, .42)[::2]
            o.lathe(M, c, [(.12, S.y + y - .8), (.42, S.y + y - .15), (.42, S.y + y)], 6, TRIM)
            saint(M, c, S.y + y, 2.3, W.n, int(u + k), "f")
            o.lathe(M, c, [(.46, S.y + y + 2.7), (.46, S.y + y + 3.0), (.22, S.y + y + 3.3), (0, S.y + y + 4.7)], 6, TRIM)
    p = q + way * (reach * .45)
    _needle(M, S, p[0], p[1], y1 + 1.2, tip - y1 - 1.2, 1.35, fine, math.atan2(way[1], way[0]))


def _sides(M, S, fine) -> None:
    """The nave: three walls one behind the other on each side, arches thrown from one to the next."""
    for s in (1, -1):
        run = lambda a, b, v: ((a, v), (b, v)) if s > 0 else ((b, -v), (a, -v))
        for (a, b) in zip(BAYS, BAYS[1:]):
            _bay(M, S, *run(a, b, OUTER), S.low, LOW, 5.0, 6.8, 23.6, 4, fine)
            _bay(M, S, *run(a, b, INNER), LOW, MIDDLE, 2.6, LOW + 1.4, MIDDLE - 1.6, 2, fine, 1.8, .6, False)
            _bay(M, S, *run(a, b, NAVE), MIDDLE, HIGH, 2.8, MIDDLE + 2.6, HIGH - 1.8, 2, fine, 2.0, .6, False)
        for i, u in enumerate(BAYS[1:-1]):
            _buttress(M, S, u, s * OUTER, (0, s), LOW, 47.5, fine=fine)
            _needle(M, S, u, s * INNER, MIDDLE, 17.5, 1.2, fine)
            _needle(M, S, u, s * NAVE, HIGH, 15.0, 1.15, fine)
            _flyer(M, S, u, s * (OUTER + .4), u, s * (INNER + .1), LOW + 3.6, MIDDLE - .6, .7, .4)
            _flyer(M, S, u, s * (INNER + .2), u, s * (NAVE + .1), MIDDLE + 4.0, HIGH - 1.2, .7, .4)


def _terraces(M, S) -> None:
    """Roofs of marble slabs that people walk on."""
    c, w, r = CROSS
    flat = lambda a, b, v0, v1, y0, y1: _slope(M, S, [((a, v0), y0), ((b, v0), y0), ((b, v1), y1), ((a, v1), y1)], LEVEL)
    for s in (1, -1):
        for a, b in ((2.0, c - w + .5), (c + w - .5, EAST)):
            flat(a, b, s * OUTER, s * INNER, LOW, LOW + .9)
            flat(a, b, s * INNER, s * NAVE, MIDDLE, MIDDLE + .9)
        flat(2.0, EAST + 1, s * NAVE, 0, HIGH, HIGH + 2.4)
        # the arms, broader by an aisle on each side
        across = lambda u0, u1, y0, y1: _slope(M, S, [((u0, s * NAVE), y0), ((u0, s * r), y0), ((u1, s * r), y1), ((u1, s * NAVE), y1)], LEVEL)
        for k in (-1, 1):
            across(c + k * w, c + k * NAVE, MIDDLE, MIDDLE + .9)
            across(c + k * NAVE, c, HIGH, HIGH + 2.4)


def _arms(M, S, fine) -> None:
    """The transept: each arm three aisles broad, with a great window at its end."""
    c, w, r = CROSS
    for s in (1, -1):
        west, east = c - w, c + w
        vs = [OUTER, r]
        for k, u in ((-1, west), (1, east)):  # its flanks, that look west and east
            out = lambda a, b, u=u: ((u, a), (u, b)) if (k < 0) == (s > 0) else ((u, b), (u, a))
            _bay(M, S, *out(s * vs[0], s * vs[1]), S.low, MIDDLE, 5.0, 7.5, 27.5, 4, fine)
            _bay(M, S, *out(s * INNER, s * OUTER), LOW, MIDDLE, 2.6, LOW + 1.4, MIDDLE - 1.6, 2, fine, 1.8, .6, False)
            for a, b in ((NAVE, INNER), (INNER, (INNER + r) / 2), ((INNER + r) / 2, r)):
                _bay(M, S, *(lambda p, q, x: ((x, p), (x, q)) if (k < 0) == (s > 0) else ((x, q), (x, p)))(s * a, s * b, c + k * NAVE), MIDDLE, HIGH, 2.8, MIDDLE + 2.6, HIGH - 1.8, 2, fine, 2.0, .6, False)
            for v in (INNER, (INNER + r) / 2):
                _needle(M, S, c + k * NAVE, s * v, HIGH, 15.0, 1.15, fine)
            for v in (OUTER + 1.4, r - 1.3):
                _buttress(M, S, u, s * v, (k, 0), MIDDLE, 54.0, 2.2, fine=fine)
        end = lambda a, b: ((a, r * s), (b, r * s)) if s > 0 else ((b, -r), (a, -r))
        _bay(M, S, *end(west, c - NAVE), S.low, MIDDLE, 4.6, 7.5, 27.5, 4, fine)
        _bay(M, S, *end(c + NAVE, east), S.low, MIDDLE, 4.6, 7.5, 27.5, 4, fine)
        W = _bay(M, S, *end(c - NAVE, c + NAVE), S.low, HIGH, 7.6, 8.0, 34.0, 6, fine)
        W.plate(shapely.Polygon([(0, HIGH - .1), (W.L, HIGH - .1), (NAVE, HIGH + 2.5)]), 0, -.4, BLANK)
        for u, y, tip in ((west + 1, MIDDLE, 54.0), (c - NAVE, HIGH, 64.0), (c + NAVE, HIGH, 64.0), (east - 1, MIDDLE, 54.0)):
            _buttress(M, S, u, s * r, (0, s), y, tip, 2.6, fine=fine)


def _choir(M, S, fine) -> None:
    """East of the transept: two bays, and the apse with the greatest windows of all."""
    c, w, _ = CROSS
    a, b = c + w, EAST
    m = (a + b) / 2
    for s in (1, -1):
        run = lambda u0, u1, v: ((u0, v), (u1, v)) if s > 0 else ((u1, -v), (u0, -v))
        for u0, u1 in ((a, m), (m, b)):
            _bay(M, S, *run(u0, u1, OUTER), S.low, LOW, 4.4, 6.8, 22.5, 3, fine)
            _bay(M, S, *run(u0, u1, INNER), LOW, MIDDLE, 2.6, LOW + 1.4, MIDDLE - 1.6, 2, fine, 1.8, .6, False)
            _bay(M, S, *run(u0, u1, NAVE), MIDDLE, HIGH, 2.8, MIDDLE + 2.6, HIGH - 1.8, 2, fine, 2.0, .6, False)
        for u in (m, b - .8):
            _buttress(M, S, u, s * OUTER, (0, s), LOW, 47.5, fine=fine)
            _needle(M, S, u, s * INNER, MIDDLE, 17.5, 1.2, fine)
            _needle(M, S, u, s * NAVE, HIGH, 15.0, 1.15, fine)
            _flyer(M, S, u, s * (INNER + .2), u, s * (NAVE + .1), MIDDLE + 4.0, HIGH - 1.2, .7, .4)
        back = ((b, OUTER), (b, INNER)) if s > 0 else ((b, -INNER), (b, -OUTER))
        _bay(M, S, *back, S.low, LOW, 0, 0, 0, 1, fine)
    ring = [(b, INNER + 1), APSE[1], APSE[2]]
    P = ring + [(u, -v) for u, v in ring[::-1]]
    for i, (p, q) in enumerate(zip(P, P[1:])):
        big = i in (1, 2, 3)
        _bay(M, S, p, q, S.low, MIDDLE, 8.2 if big else 0, 7.0, 29.5, 6, fine)
    for (u, v) in P[1:-1]:
        _buttress(M, S, u - .5, v, (u - b + 6, v), MIDDLE, 56.0, 3.0, 2.4, fine)
    high = [(b, NAVE), (b + 5.5, 6.4), (b + 8.0, 0), (b + 5.5, -6.4), (b, -NAVE)]
    for p, q in zip(high, high[1:]):
        _bay(M, S, p, q, MIDDLE, HIGH, 2.8, MIDDLE + 2.6, HIGH - 1.8, 2, fine, 2.0, .6, False)
        _slope(M, S, [(p, HIGH), (q, HIGH), ((b, 0), HIGH + 2.4)], LEVEL)
    for u, v in high[1:-1]:
        _needle(M, S, u, v, HIGH, 15.0, 1.15, fine)
    _slope(M, S, [(p, MIDDLE) for p in P], LEVEL)


def _door(W: Wall, x, w, h, fine, great=False) -> None:
    """One of the five: a frame of the sixteenth century, half columns, a gable broken by a bust, two leaves of bronze in panels. The wall is open there."""
    M, S = W.M, W.S
    with wearing(M, TIMBER=(K.METAL, "#4a4a3c", 0)):
        W.flat(shapely.box(x - w / 2, 0, x + w / 2, h), -1.5, TIMBER)
        if fine:
            for i in (-1, 1):
                for k in range(5):
                    cx, y = x + i * w * .25, .5 + (h - .8) * k / 5
                    W.box(cx - w * .19, cx + w * .19, y, y + (h - .8) / 5 - .22, -1.5, -1.40, TIMBER)
            W.box(x - .07, x + .07, 0, h, -1.5, -1.36, TIMBER)
    t = w * .13
    for i in (-1, 1):
        W.box(x + i * (w / 2 + t / 2) - t / 2, x + i * (w / 2 + t / 2) + t / 2, 0, h + t, -1.5, .16, TRIM)
        cx = x + i * (w / 2 + t + w * .11)
        c = W.P(cx, 0, .5)[::2]
        r = w * .085
        o.lathe(M, c, [(r * 1.5, S.y + .0), (r * 1.5, S.y + .9), (r * 1.15, S.y + 1.0), (r, S.y + 1.3), (r * .86, S.y + h - .3), (r * 1.4, S.y + h + .3), (r * 1.4, S.y + h + .5)], 12 if fine else 6, TRIM)
    W.box(x - w / 2, x + w / 2, h, h + t, -1.5, .16, TRIM)
    half = w * .84
    W.box(x - half, x + half, h + .5, h + 1.5, 0, .95, TRIM)
    W.box(x - half - .2, x + half + .2, h + 1.5, h + 1.8, 0, 1.2, TRIM)
    top = h + 1.8
    if great or int(x) % 2:
        arc = shapely.Point(x, top - half * .55).buffer(half * 1.18, quad_segs=8).intersection(shapely.box(x - half, top, x + half, top + half))
    else:
        arc = shapely.Polygon([(x - half, top), (x + half, top), (x, top + half * .55)])
    W.plate(arc, .75, 0, BLANK)
    W.plate(arc.difference(arc.buffer(-.28, join_style="mitre")), 1.1, 0, TRIM)
    if fine:
        saint(M, W.P(x, 0, .85)[::2], S.y + top + .15, half * .46, W.n, int(x), "t")


def _framed(W: Wall, x, w, y0, y1, fine) -> None:
    """A window of the same hands as the doors: a square frame with a gable, Gothic panes behind it."""
    W.flat(shapely.box(x - w / 2, y0, x + w / 2, y1), -1.0, GLASS)
    for k in (-1, 1):
        W.box(x + k * w / 6 - .09, x + k * w / 6 + .09, y0, y1, -1.0, -.75, TRIM)
        W.box(x + k * (w / 2 + .3) - .3, x + k * (w / 2 + .3) + .3, y0 - .4, y1 + .3, 0, .4, TRIM)
    for y in np.linspace(y0, y1, 5)[1:-1]:
        W.box(x - w / 2, x + w / 2, y - .06, y + .06, -1.0, -.82, TRIM)
    W.box(x - w / 2 - .8, x + w / 2 + .8, y0 - .8, y0 - .4, 0, .75, TRIM)
    W.box(x - w / 2 - .7, x + w / 2 + .7, y1 + .3, y1 + .9, 0, .7, TRIM)
    g = shapely.Polygon([(x - w / 2 - .8, y1 + .9), (x + w / 2 + .8, y1 + .9), (x, y1 + .9 + w * .32)])
    W.plate(g, .3, 0, BLANK)
    W.plate(g.difference(g.buffer(-.24, join_style="mitre")), .72, 0, TRIM)


def _front(M, S, fine) -> None:
    """West: a wall of marble as high in the middle as it is broad on each side, six great piers, five doors, five windows over them and the old pointed ones over those."""
    W = Wall(M, S, (0, -OUTER), (0, OUTER))
    m = OUTER
    top = lambda x: PEAK - 6.5 * abs(x) / NAVE if abs(x) <= NAVE else 44.5 - (abs(x) - NAVE) * .95 if abs(x) <= INNER else 33.0 - (abs(x) - INNER) * .62
    edge = [(-OUTER, top(OUTER)), (-INNER - 1e-3, top(INNER + 1e-3)), (-INNER, top(INNER)), (-NAVE - 1e-3, top(NAVE + 1e-3)), (-NAVE, top(NAVE)), (0, PEAK)]
    outline = shapely.Polygon([(m + x, y) for x, y in [(OUTER, S.low), (-OUTER, S.low), *edge]] + [(m - x, y) for x, y in edge[-2::-1]])
    doors = [(0, 5.4, 10.4), (-14.2, 3.7, 7.4), (14.2, 3.7, 7.4), (-23.2, 3.2, 6.6), (23.2, 3.2, 6.6)]
    squares = [(0, 5.0, 18.6, 25.4), (-14.2, 3.0, 13.6, 19.0), (14.2, 3.0, 13.6, 19.0), (-23.2, 2.7, 12.4, 17.2), (23.2, 2.7, 12.4, 17.2)]
    points = [(0, 5.2, 31.0, 46.0, 4), (-5.6, 2.1, 31.0, 42.5, 2), (5.6, 2.1, 31.0, 42.5, 2), (-14.2, 3.2, 24.6, 34.8, 3), (14.2, 3.2, 24.6, 34.8, 3), (-23.2, 2.6, 21.4, 28.0, 2), (23.2, 2.6, 21.4, 28.0, 2)]
    holes = [shapely.box(m + x - w / 2, 0, m + x + w / 2, h) for x, w, h in doors] + [shapely.box(m + x - w / 2, a, m + x + w / 2, b) for x, w, a, b in squares] + [lancet(m + x, w, a, b) for x, w, a, b, _ in points]
    W.plate(outline.difference(shapely.union_all(holes)), 0, -1.5, BLANK)
    for x, w, h in doors:
        _door(W, m + x, w, h, fine, x == 0)
    for x, w, a, b in squares:
        _framed(W, m + x, w, a, b, fine)
    for x, w, a, b, n in points:
        window(W, m + x, w, a, b, n, .9, hood=fine)
        gablet(W, m + x, w * .62, b - w * .4, w * .8, 0, .3, 3 if fine else 0)
    if fine:  # panels on all that is left, row over row
        taken = [(x - w / 2 - 1.25, x + w / 2 + 1.25, a - 1.0, b + 1.5) for x, w, a, b in squares] + [(x - w * .84 - .1, x + w * .84 + .1, 0, h + 1.8 + w * .55) for x, w, h in doors]
        taken += [(x - w / 2 - .35, x + w / 2 + .35, a - .5, b) for x, w, a, b, _ in points] + [(x - w * .7, x + w * .7, b - w * .5, b + w * .75) for x, w, a, b, _ in points]
        for x0, x1 in ((-26.6, -23.2), (-23.2, -20.3), (-17.6, -14.2), (-14.2, -10.9), (-8.4, -5.6), (-5.6, 0), (0, 5.6), (5.6, 8.4), (10.9, 14.2), (14.2, 17.6), (20.3, 23.2), (23.2, 26.6)):
            roof = min(top(x0), top(x1)) - 1.3
            cuts = sorted({2.4, 11.6, 21.0, roof, *(y for q in taken if q[0] < x1 and q[1] > x0 for y in q[2:] if 2.4 < y < roof)})
            for y0, y1 in zip(cuts, cuts[1:]):
                here = [q for q in taken if q[2] < y1 - .01 and q[3] > y0 + .01]
                left = shapely.box(x0, 0, x1, 1).difference(shapely.union_all([shapely.box(q[0], -1, q[1], 2) for q in here]))
                for g in getattr(left, "geoms", [left]):
                    if not g.is_empty:
                        _panels(W, m + g.bounds[0], m + g.bounds[2], y0 + .15, y1 - .15)
    for y in (12.0 - .2, 20.7):
        W.ledge(y, .55, .45, z=0.0)
    W.box(0, W.L, S.low, 1.6, 0, .4, TRIM, top=.15)
    # up the slopes runs the lace, a ledge under it
    for s in (-1, 1):
        for a, b in ((0, NAVE), (NAVE + .1, INNER), (INNER + .1, OUTER)):
            q = sorted((s * a, s * b))
            _crest(W, m + q[0], m + q[1], top(q[0] if s < 0 or a else 1e-3) + .2, top(q[1] if s > 0 or a else 1e-3) + .2, 2.4, 1.2 if fine else 3.5, -.2)
    # behind it the wall has a back, and steps down to the terraces
    for s in (1, -1):
        for v, y in ((NAVE, 44.5), (INNER, 33.0)):
            V = Wall(M, S, *(((0, v), (2.2, v)) if s > 0 else ((2.2, -v), (0, -v))))
            V.plate(shapely.box(0, y - 9, 2.2, y + 4), 0, 0, BLANK)
    B = Wall(M, S, (2.1, OUTER), (2.1, -OUTER))
    B.plate(outline.intersection(shapely.box(0, LOW - 1, 2 * m, PEAK)), 0, -.5, BLANK)
    # the piers: a pair each side of the nave, one between the aisles, a broad pair at the corners
    for s in (-1, 1):
        for v, y1, tip, r, t in ((9.65, 49.0, 66.0, 2.4, 2.5), (18.9, 35.0, 52.5, 2.3, 2.4), (28.2, 28.5, 45.5, 2.3, 2.6)):
            _buttress(M, S, .1, s * v, (-1, 0), y1, tip, r, t, fine)
            if v < 11 or v > 27:  # (its twin)
                _needle(M, S, 1.4, s * (v - .2), y1, tip - y1 - 5, 1.2, fine)
        _needle(M, S, .4, s * 4.8, top(4.8) + .2, 11.0, 1.0, fine)
        _needle(M, S, .4, s * 14.3, top(14.3) + .2, 11.5, 1.0, fine)
        _needle(M, S, .4, s * 23.4, top(23.4) + .2, 11.0, 1.0, fine)
        end = ((0, OUTER), (3.2, OUTER)) if s > 0 else ((3.2, -OUTER), (0, -OUTER))
        _bay(M, S, *end, S.low, LOW, 0, 0, 0, 1, fine)
        _buttress(M, S, 1.6, s * OUTER, (0, s), LOW, 45.5, 3.0, 2.6, fine)
    _needle(M, S, .4, 0, PEAK + .2, 11.5, 1.15, fine)


def _joints(M, S, fine) -> None:
    """Where nave, choir and arms meet, the wall of the high roof goes on to the crossing."""
    c, w, _ = CROSS
    for s in (1, -1):
        for a, b in ((BAYS[-1], c - NAVE), (c + NAVE, c + w)):
            _bay(M, S, *(((a, NAVE), (b, NAVE)) if s > 0 else ((b, -NAVE), (a, -NAVE))), MIDDLE, HIGH, 2.8, MIDDLE + 2.6, HIGH - 1.8, 2, fine, 2.0, .6, False)
            _needle(M, S, (c - w) if a < c else (c + w), s * NAVE, HIGH, 15.0, 1.15, fine)


def _tower(M, S, fine) -> None:
    """Over the crossing an eight-sided tower in three storeys of windows, four turrets at its corners, and the spire with the gilded Madonna on top."""
    u, _, _ = CROSS
    ring = lambda r: [(u + r * math.cos(k), r * math.sin(k)) for k in (np.arange(8) * math.pi / 4 + math.pi / 8)[::-1]]
    y = HIGH - 1
    for r, tall, w in ((9.4, 13.5, 3.0), (7.4, 6.5, 2.2)):
        R = ring(r)
        for p, q in zip(R, R[1:] + R[:1]):
            _bay(M, S, p, q, y, y + tall, w, y + 3.2 if tall > 9 else y + 1.2, y + tall - 1.6, 2, fine, 2.0, .6, False)
        _slope(M, S, [(p, y + tall) for p in R], LEVEL)
        if r > 8:
            for p in R:
                _needle(M, S, p[0], p[1], y + tall, 10.5, 1.0, fine)
        y += tall
    for a in range(4):  # the turrets, each a stair in a cage of stone
        t = a * math.pi / 2 + math.pi / 4
        cu, cv = u + 11.2 * math.cos(t), 11.2 * math.sin(t)
        for y0, h, r in ((HIGH - 1, 13, 1.7), (HIGH + 12, 8, 1.4)):
            Q = [(cu + r * math.cos(k), cv + r * math.sin(k)) for k in (np.arange(6) * math.pi / 3)[::-1]]
            for p, q in zip(Q, Q[1:] + Q[:1]):
                W = Wall(M, S, p, q)
                g = shapely.box(0, y0, W.L, y0 + h)
                W.plate(g.difference(shapely.union_all([cusped(W.L / 2, W.L * .33, y0 + h * k + .4, y0 + h * (k + .5) - .4) for k in (0, .5)])), 0, -.18, TRIM)
            _slope(M, S, [(p, y0 + h) for p in Q], LEVEL)
        M.box(S.w(cu, cv), S.e, (.45, .45), S.y + HIGH, S.y + HIGH + 20, BLANK)
        _needle(M, S, cu, cv, HIGH + 20, 13.5, 1.5, fine)
    # the great spire: its ribs lean in from the eight corners, and stand up in a cage of shafts
    c, y1, tip = S.w(u, 0), y, 104.2
    M.box(c, S.e, (1.0, 1.0), S.y + y1 - 1, S.y + 84, BLANK)
    for k in np.arange(8) * math.pi / 4 + math.pi / 8:
        for (r0, a), (r1, b) in zip([(6.4, y1), (3.6, y1 + 5), (2.4, y1 + 11), (2.0, y1 + 19)], [(3.6, y1 + 5), (2.4, y1 + 11), (2.0, y1 + 19), (1.5, y1 + 21)]):
            p, q = S.w(u + r0 * math.cos(k), r0 * math.sin(k)), S.w(u + r1 * math.cos(k), r1 * math.sin(k))
            M.bar((p[0], S.y + a, p[1]), (q[0], S.y + b, q[1]), .42, .42, K.BOX, TRIM)
        _needle(M, S, u + 2.3 * math.cos(k), 2.3 * math.sin(k), y1 + 19, 6.0, .55, False)
        _needle(M, S, u + 5.0 * math.cos(k), 5.0 * math.sin(k), y1 + 2, 8.0, .6, False)
    for yy in (y1 + 11, y1 + 15, y1 + 19):
        o.lathe(M, c, [(2.0, S.y + yy - .25), (2.6, S.y + yy), (2.6, S.y + yy + .25), (1.6, S.y + yy + .3)], 8, TRIM, crease=.3)
    R = [np.array(S.w(u + 1.5 * math.cos(k), 1.5 * math.sin(k))) for k in np.arange(8) * math.pi / 4 + math.pi / 8]
    o.tent(M, R, S.y + 84 - 1, (c[0], S.y + tip, c[1]), BLANK)
    o.lathe(M, c, [(.3, S.y + tip - 3.2), (.75, S.y + tip - 2.6), (.75, S.y + tip - 2.2), (.35, S.y + tip - 1.8), (.45, S.y + tip)], 8, TRIM)
    with wearing(M, TRIM=(K.GOLD, "#d2a640", 0)):
        saint(M, c, S.y + tip, 4.2, -S.e, 0, "n")


def raise_(M, S: Scheme, fine: bool) -> None:
    _sides(M, S, fine)
    _terraces(M, S)
    _arms(M, S, fine)
    _choir(M, S, fine)
    _joints(M, S, fine)
    _front(M, S, fine)
    _tower(M, S, fine)

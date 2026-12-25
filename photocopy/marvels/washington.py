"""Washington's four white monuments: the Capitol under its dome of cast iron, the White House with a square porch to the north and a round one to the south, the Lincoln Memorial
inside its thirty-six Doric columns, and the obelisk. Plans are the map's, evened out about their axes; heights are the published ones, shared out as photographs show them."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..gothic import Wall as Plain
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, WHOLE, _slope, quad, round_, saint, wearing

CAPITOL, HOUSE, LINCOLN, NEEDLE = "United States Capitol", "White House", "Lincoln Memorial", "Washington Monument"
ROWS = [
    dict(name=CAPITOL, at=(38.8899, -77.0091), front=(38.889810, -77.008465), way=270.0, level=(38.88981, -77.0083)),
    dict(name=HOUSE, at=(38.8977, -77.0366), front=(38.897911, -77.036553), way=180.0,
         gone=[(38.897855, -77.036553), (38.897649, -77.037060), (38.897491, -77.036647), (38.897491, -77.036470)]),
    dict(name=LINCOLN, at=(38.8893, -77.0502), front=(38.889272, -77.049957), way=270.0, gone=[(38.889281, -77.049502)]),
    dict(name=NEEDLE, at=(38.8895, -77.0353), front=(38.889475, -77.035144), way=270.0),
]
TAU = 2 * math.pi
IRONWHITE, BRONZE = (K.PLASTER, "#ebe7dd", 0), (K.PLASTER, "#2b4435", 0)


def wear(which: str) -> dict:
    wall, trim, size, floor = {CAPITOL: ("#dfd9cc", "#e6e1d6", .5, "#c4bfb4"), HOUSE: ("#f0ede5", "#f4f1ea", 0, "#b9b5ac"), LINCOLN: ("#e2dfd7", "#e7e4dc", .7, "#d2cec4"), NEEDLE: ("#e2dccf", "#dcd5c7", .6, "#c9c3b6")}[which]
    white = K.PLASTER if which == HOUSE else K.STONE
    return {BLANK: (white, wall, size), TRIM: (white, trim, 0 if which == HOUSE else WHOLE), GLASS: (K.PANE, "#262d31", 0), PITCHED: (K.METAL, "#a9aca8", 0), LEVEL: (K.STONE, floor, 1.2), SHEET: (K.PLASTER, "#afc0b4", 0),
            TIMBER: (K.WOOD, "#4a3226", .3), IRON: (K.METAL, "#1f2322", 0), GILT: (K.GOLD, "#c9a24a", 0)}


# ------------------------------------------------------------------------------------------------ plans

def _even(half) -> shapely.Polygon:
    """A plan that is the same on both sides of its axis, from one half of it."""
    return shapely.Polygon([*half, *((u, -v) for u, v in half[::-1])]).buffer(0).simplify(.001)


def _cuts(a, b, most=15.0):
    """Lengths of a long piece: soot.py looks over its ledges point by point, and is quick only with short ones."""
    q = np.linspace(a, b, max(1, math.ceil(abs(b - a) / most)) + 1)
    return list(zip(q[:-1].tolist(), q[1:].tolist()))


class Wall(Plain):
    def box(self, x0, x1, *a, **k):
        for p, q in _cuts(x0, x1):
            super().box(p, q, *a, **k)


def _loop(g) -> list:
    """Its corners, so that whoever follows them has the building behind each wall, left to right."""
    return [(float(a), float(b)) for a, b in shapely.geometry.polygon.orient(g, -1.0).exterior.coords[:-1]]


def _walls(M, S, g, least=.3):
    p = _loop(g)
    for a, b in zip(p, p[1:] + p[:1]):
        W = Wall(M, S, a, b)
        if W.L > least:
            W.p, W.q = a, b
            yield W


def _path(S, g, most=1e9) -> list:
    p = _loop(g)
    return [S.w(*(np.array(a) + (np.array(b) - a) * t)) for a, b in zip(p, p[1:] + p[:1]) for t, _ in _cuts(0, 1, most / max(math.dist(a, b), 1e-6))]


E1, E2, E3 = 8.5, 11.6, 14.2  # the wings' east side: the porch's columns, those beside it, the wall that ends them
HALL = [(15.3, 0), (15.3, 11.95), (18.7, 11.95), (18.7, 25.4), (22, 25.4), (22, 53), (28.8, 53), (28.8, 67.5), (E2, 67.5), (E2, 77.2), (E1, 77.2), (E1, 101.2), (E2, 101.2), (E2, 110.9), (32.2, 110.9), (32.2, 114.2), (70.7, 114.2), (70.7, 110.9),
        (88.6, 110.9), (88.6, 105.6), (92, 105.6), (92, 72.3), (88.6, 72.3), (88.6, 67.5), (59.8, 67.5), (59.8, 53), (70.3, 53), (70.3, 26.6), (92.3, 26.6), (92.3, 16.5), (96, 16.5), (96, 0)]  # what its cornice follows
CORE = [(24.6, 0), (24.6, 25.0), (22.3, 25.0), (22.3, 52.7), (31.8, 52.7), (31.8, 67.8), (17.4, 67.8), (17.4, 110.6), (32.5, 110.6), (32.5, 111.9), (70.4, 111.9), (70.4, 110.6), (88.3, 110.6), (88.3, 105.3), (89.7, 105.3), (89.7, 72.6), (88.3, 72.6),
        (88.3, 67.8), (59.5, 67.8), (59.5, 52.7), (70, 52.7), (70, 26.3), (92, 26.3), (92, 16.2), (93.2, 16.2), (93.2, 0)]  # and the walls, that stand back behind columns
HEART = 52.55  # how far in the dome's middle is

HOUSE_AXIS = 26.1  # half its length
BOW = 37.9, 5.1, 7.55  # the middle of the round porch, the wall's radius, the columns'


def _house(out=0.0, r=None):
    b = shapely.box(12.8 - out, -HOUSE_AXIS - out, 39.3 + out, HOUSE_AXIS + out)
    return b if r is None else b.union(shapely.Point(BOW[0], 0).buffer(r + out, quad_segs=12).intersection(shapely.box(38, -20, 60, 20)))


def ground(which: str) -> list:
    if which == CAPITOL:
        g = shapely.union_all([_even(HALL).buffer(.8, join_style="mitre"), shapely.box(0, -12, 20, 12), *(shapely.box(-12, s * 89 - 15.4, 12, s * 89 + 15.4) for s in (-1, 1)), shapely.box(90, -40, 121, 40)])
        return _loop(g)
    if which == HOUSE:
        return _loop(shapely.union_all([_house(.4, 9.2), shapely.box(-.5, -8.4, 13, 8.4), shapely.box(18.5, 26, 34.8, 64.4)]))
    if which == LINCOLN:
        return _loop(shapely.box(-2.2, -30.8, 39.4, 30.8))
    return _loop(shapely.box(.1, -8.4, 16.9, 8.4))


# ------------------------------------------------------------------------------------------------ columns

def _fluted(M, c, y0, y1, r0, r1, n, k, deep, rows=3) -> None:
    """A shaft of n hollows with sharp edges between them, that narrows upward in a faint curve."""
    t = np.linspace(0, 1, rows + 1)
    r = r0 + (r1 - r0) * t ** 1.4
    s = np.arange(k + 1) / k
    f, lean = 1 - deep * np.sin(np.pi * s), deep * n / 2 * np.cos(np.pi * s)
    l = np.hypot(1, lean)
    own = (abs(c[0]) * 7.3 + abs(c[1]) * 3.1) % 1
    for i in range(n):
        a = (i + s) * TAU / n
        ca, sa = np.cos(a), np.sin(a)
        P = np.stack([c[0] + np.outer(r, f * ca), np.repeat((y0 + (y1 - y0) * t)[:, None], k + 1, 1), c[1] + np.outer(r, f * sa)], 2)
        N = np.repeat(np.stack([(ca - lean * sa) / l, 0 * ca, (sa + lean * ca) / l], 1)[None], rows + 1, 0)
        o.sheet(M, P, N, TRIM, np.stack([np.repeat((o.ROUND + own * 9 + a * r0)[None], rows + 1, 0), np.full((rows + 1, k + 1), own * 60)], 2))


def _column(M, S, u, v, y0, y1, r, fine=True, order="corinthian", flutes=0, rich=False, plinth=0.0, d=None, n=16) -> None:
    """One that stands free. `flutes` hollows in its shaft, `plinth` a block under it, `rich` a capital with all its leaves."""
    c, d = S.w(u, v), tuple(S.e if d is None else d)
    a, b = S.y + y0, S.y + y1
    n = n if fine else 6
    if plinth:
        M.box(c, d, (r * 1.45, r * 1.45), a, a + plinth, TRIM)
        a += plinth
    top = r * .85
    cap = r * dict(corinthian=2.35, ionic=1.0, doric=.95)[order]
    foot = 0.0
    if order != "doric":
        foot = r * .85
        if not plinth:
            M.box(c, d, (r * 1.4, r * 1.4), a, a + foot * .37, TRIM)
        o.lathe(M, c, [(r * x, a + foot * y) for x, y in ([(1.28, .3), (1.40, .46), (1.24, .60), (1.15, .70), (1.25, .81), (1.0, 1.0)] if fine else [(1.4, .3), (1, 1)])], n, TRIM, crease=1.2)
    if flutes and fine:
        _fluted(M, c, a + foot, b - cap, r, top, flutes, 4 if order == "doric" else 2, .042 if order == "doric" else .05, 3 if order == "doric" else 2)
    else:
        o.lathe(M, c, [(r, a + foot), (r * .98, a + foot + (b - a) * .36), (top, b - cap)] if fine else [(r, a), (top, b - cap)], n, TRIM, crease=.9)
    y = b - cap
    if order == "doric":
        o.lathe(M, c, [(top, y), (top * 1.04, y + cap * .10), (top, y + cap * .14), (top * 1.12, y + cap * .30), (top * 1.36, y + cap * .54), (top * 1.42, y + cap * .62)] if fine else [(top, y), (top * 1.4, y + cap * .6)], n * 2 if fine else 8, TRIM, crease=.9)
        M.box(c, d, (r * 1.27, r * 1.27), y + cap * .60, b, TRIM, under=True)
    elif order == "ionic" and fine:
        o._scrolled(M, c, d, y, cap, top, n)
    else:
        if rich and fine and o.afford(M, "capitals", 2510, 61000):
            o.carved(M, "fc", c, y, (-d[1], d[0]), (top, cap / 2.5, top))
            o.lathe(M, c, [(top * 1.02, y), (top * 1.14, y + cap * .55), (top * 1.44, y + cap * .88)], 10, TRIM, crease=1.2)
        elif fine:
            o.lathe(M, c, [(top * 1.12, y), (top * 1.0, y + cap * .06), (top * 1.42, y + cap * .36), (top * 1.12, y + cap * .40), (top * 1.52, y + cap * .70), (top * 1.18, y + cap * .73), (top * 1.62, y + cap * .92)], 16 if n > 12 else 12, TRIM, crease=.7, lobes=8 if n > 12 else 6, depth=.16)
        else:
            o.lathe(M, c, [(top, y), (top * 1.5, b)], n, TRIM)
        M.box(c, d, (r * 1.28, r * 1.28), b - cap * .12, b, TRIM, under=True)


def _flat_column(W, x, y0, y1, w, proud, order="corinthian", fine=True) -> None:
    """A pilaster: foot, shaft and a capital in two flaring rows."""
    W.box(x - w / 2, x + w / 2, y0, y1, 0, proud, TRIM)
    if not fine:
        return
    W.box(x - w * .62, x + w * .62, y0, y0 + w * .28, 0, proud + .10, TRIM)
    W.box(x - w * .56, x + w * .56, y0 + w * .28, y0 + w * .46, 0, proud + .05, TRIM, top=.04)
    cap = w * (1.1 if order == "corinthian" else .5)
    for k, (a, b, out) in enumerate(((0, .45, .10), (.45, .86, .20), (.86, 1, .24)) if order == "corinthian" else ((.0, .8, .14), (.8, 1, .2))):
        ya, yb, e0, e1 = y1 - cap * (1 - a), y1 - cap * (1 - b), out * (.15 if k < 2 else 1), out
        A, B, C, D = [W.P(x + s * (w / 2 + e), y, proud + e) for y, e in ((ya, e0), (yb, e1)) for s in (-1, 1)]
        quad(W.M, [A, B, D, C], (W.face[0], -.3, W.face[2]), TRIM)
        for s, p, q in ((-1, A, C), (1, B, D)):
            quad(W.M, [p, q, W.P(x + s * (w / 2 + e1), yb, 0), W.P(x + s * (w / 2 + e0), ya, 0)], (W.d[0] * s, -.2, W.d[1] * s), TRIM)
        quad(W.M, [W.P(x - w / 2 - e1, yb, 0), W.P(x + w / 2 + e1, yb, 0), D, C], (0, 1, 0), TRIM)


# ------------------------------------------------------------------------------------------------ walls, ledges and rails

def _window(W, *a, **k) -> None:
    """One window. Its frame is painted, not hewn: soot.py is to look for ledges on the walls, not on every sill."""
    with wearing(W.M, TRIM=(K.PLASTER, W.M.wear[TRIM][1], 0)):
        _sash(W, *a, **k)


def _sash(W, x, w, y0, y1, head="", deep=.5, fine=True, arch=False, panes=(2, 4), frame=.2, z=0.0) -> None:
    """What fills an opening: glass, sash bars, a frame round it, a sill, and over it a ledge (c), a gable (p) or a bow (s)."""
    g = round_(x, w, y0, y1) if arch else shapely.box(x - w / 2, y0, x + w / 2, y1)
    W.flat(g, z - deep + .01, GLASS)
    if not fine:
        return
    bars = [shapely.box(x - w / 2 + w * i / panes[0] - .035, y0, x - w / 2 + w * i / panes[0] + .035, y1) for i in range(1, panes[0])] + \
           [shapely.box(x - w / 2, y0 + (y1 - y0) * i / panes[1] - (.05 if 2 * i == panes[1] else .03), x + w / 2, y0 + (y1 - y0) * i / panes[1] + (.05 if 2 * i == panes[1] else .03)) for i in range(1, panes[1])]
    for b in bars:
        b = b.intersection(g)
        if not b.is_empty and b.geom_type == "Polygon":
            W.flat(b, z - deep + .06, TRIM)
    if frame:
        W.plate(g.buffer(frame, join_style="mitre", quad_segs=4).difference(g).intersection(shapely.box(x - w, y0, x + w, y1 + 9)), z + .10, z, TRIM)
        W.box(x - w / 2 - frame - .08, x + w / 2 + frame + .08, y0 - .2, y0, z, z + .22, TRIM)
    if head:
        a, b, y = x - w / 2 - frame - .22, x + w / 2 + frame + .22, y1 + frame + .16
        W.box(a, b, y, y + .18, z, z + .42, TRIM)
        for s in (-1, 1):
            W.box(*sorted((x + s * (w / 2 + .02), x + s * (w / 2 + frame + .12))), y - .55, y, z, z + .26, TRIM)
        if head == "p":
            t = shapely.Polygon([(a, y + .18), (b, y + .18), (x, y + .18 + w * .40)])
        elif head == "s":
            t = shapely.Point(x, y + .18 - w * .30).buffer(math.hypot((b - a) / 2, w * .30), quad_segs=8).intersection(shapely.box(a, y + .18, b, y + 9))
        else:
            return
        W.plate(t, z + .16, z, TRIM)
        W.plate(t.difference(t.buffer(-.15, join_style="mitre")), z + .42, z + .1, TRIM)


def _bays(W, width, ends=0.0) -> tuple:
    n = max(1, round((W.L - 2 * ends) / width))
    b = (W.L - 2 * ends) / n
    return n, b, [ends + b * (i + .5) for i in range(n)]


def _blocks(W, y0, y1, holes, high=.8, fine=True, x0=0.0, x1=None) -> None:
    """Great blocks with deep joints between their courses, as every ground floor here has them."""
    x1 = W.L if x1 is None else x1
    n = max(1, round((y1 - y0) / high))
    h = (y1 - y0) / n
    for i in range(n if fine else 0):
        g = shapely.box(x0, y0 + h * i + .05, x1, y0 + h * (i + 1) - .05)
        for q in shapely.get_parts(g.difference(holes) if holes is not None else g):
            a, b, c, d = q.bounds
            if q.area > .999 * (c - a) * (d - b):
                W.box(a, c, b, d, 0, .10, BLANK)
            else:
                W.plate(q, .10, 0, BLANK)


def _lid(M, S, g, under, over) -> None:
    """The ceiling behind an architrave, and the roof behind its cornice."""
    with wearing(M, TRIM=(K.PLASTER, M.wear[TRIM][1], 0), LEVEL=(K.PLASTER, "#b9b6ae", 0)):
        M.level(_path(S, g), S.y + under, TRIM, up=False)
        M.level(_path(S, g), S.y + over, LEVEL)


def _teeth(W, y, h, out, step, x0=0.0, x1=None) -> None:
    """The row of blocks under a cornice."""
    x1 = W.L if x1 is None else x1
    n, f = max(1, round((x1 - x0) / step)), W.face
    for i in range(n):
        a = x0 + (x1 - x0) * (i + .24) / n
        b = a + (x1 - x0) / n * .52
        quad(W.M, [W.P(a, y, out), W.P(b, y, out), W.P(b, y + h, out), W.P(a, y + h, out)], f, TRIM)
        quad(W.M, [W.P(a, y, 0), W.P(b, y, 0), W.P(b, y, out), W.P(a, y, out)], (0, -1, 0), TRIM)
        for x, s in ((a, -1), (b, 1)):
            quad(W.M, [W.P(x, y, 0), W.P(x, y, out), W.P(x, y + h, out), W.P(x, y + h, 0)], (W.d[0] * s, 0, W.d[1] * s), TRIM)


def _beam(M, S, g, y, h, fine, step=.7) -> None:
    """Architrave, frieze and cornice all the way round, with blocks under the ledge."""
    o.entablature(M, _path(S, g, 15), S.y + y, h, 0, True, False, 0, fine)
    if fine:
        for W in _walls(M, S, g, 1.2):
            _teeth(W, y + h * .69, h * .108, h * .27, step)


def _rail(W, y, h, x0=0.0, x1=None, z=-.3, every=3.4, fine=True, post=.42, step=.42) -> None:
    """A balustrade along a wall's top: broad posts, and turned stones between them, here cut square."""
    M, S = W.M, W.S
    x1 = W.L if x1 is None else x1
    if x1 - x0 < .4:
        return
    at = lambda x: W.P(x, 0, z)[::2]
    for p, q in _cuts(x0, x1):
        m, l = at((p + q) / 2), (q - p) / 2
        M.box(m, W.d, (l, .20), S.y + y, S.y + y + h * .2, TRIM)
        M.box(m, W.d, (l, .22), S.y + y + h * .84, S.y + y + h, TRIM, under=True)
        if not fine:
            M.box(m, W.d, (l, .1), S.y + y + h * .2, S.y + y + h * .84, TRIM)
    if not fine:
        return
    n = max(1, round((x1 - x0) / every))
    b = (x1 - x0) / n
    for i in range(n + 1):
        x = min(max(x0 + b * i, x0 + post * .5), x1 - post * .5)
        M.box(at(x), W.d, (post, .27), S.y + y, S.y + y + h * 1.05, TRIM)
    k = max(1, round((b - 2 * post) / step))
    for i in range(n):
        for j in range(k):
            c = at(x0 + b * i + post + (b - 2 * post) * (j + .5) / k)
            o.lathe(M, c, [(.075, S.y + y + h * .2), (.125, S.y + y + h * .38), (.06, S.y + y + h * .84)], 4, TRIM, crease=2)


def _stair(M, S, p, q, n, run, y0, y1, low=None) -> None:
    """Steps up from the line p to q, seen left to right by one who comes up them; their sides go down to `low`."""
    W = Wall(M, S, p, q)
    h, low = (y1 - y0) / n, y0 if low is None else low
    for i in range(n):
        a, b, z0, z1 = y0 + h * i, y0 + h * (i + 1), -run * i, -run * (i + 1)
        for x0, x1 in _cuts(0, W.L):
            quad(M, [W.P(x0, a if i else low, z0), W.P(x1, a if i else low, z0), W.P(x1, b, z0), W.P(x0, b, z0)], W.face, LEVEL)
            quad(M, [W.P(x0, b, z0), W.P(x1, b, z0), W.P(x1, b, z1), W.P(x0, b, z1)], (0, 1, 0), LEVEL)
        for x, s in ((0, -1), (W.L, 1)):
            quad(M, [W.P(x, low, z0), W.P(x, b, z0), W.P(x, b, z1), W.P(x, low, z1)], (W.d[0] * s, 0, W.d[1] * s), BLANK)


def _block(M, S, u0, u1, v0, v1, y0, y1, kind=BLANK, cap=.0) -> None:
    """A plain block of masonry between those lines, with a slab for a lid if `cap`."""
    c, half = S.w((u0 + u1) / 2, (v0 + v1) / 2), (abs(u1 - u0) / 2, abs(v1 - v0) / 2)
    M.box(c, S.e, half, S.y + y0, S.y + y1 - cap, kind)
    if cap:
        M.box(c, S.e, (half[0] + .12, half[1] + .12), S.y + y1 - cap, S.y + y1, TRIM, under=True)


def _gable(M, S, u, v0, v1, y, rise, h, back, fine, figures=0) -> None:
    """A pediment on the front at u, between v0 and v1, the slopes carrying the cornice that runs under it, and its roof back to `back`."""
    a, b = S.w(u, v0), S.w(u, v1)
    o.pediment(M, a, b, S.y + y, rise, 0, h, ledge=h)
    m, k = (v0 + v1) / 2, h * .34
    for v, s in ((v0, -1), (v1, 1)):
        _slope(M, S, [((u + .02, v + s * h * .42), y + k * .85), ((back, v + s * h * .42), y + k * .85), ((back, m), y + rise + k), ((u + .02, m), y + rise + k)], LEVEL)
    for i in range(figures if fine else 0):  # who sits, stands and lies in it
        x = (i + .5) / figures * 2 - 1 if figures > 5 else (i - 1) * .17
        tall = rise * (1 - abs(x) * .93) * .86
        if tall > .7:
            saint(M, S.w(u - .30, m + x * (v1 - v0) / 2 * .90), S.y + y + .02, min(tall, 3.1), -S.e, i * 5 + 1, "f" if figures < 5 else "t")


# ------------------------------------------------------------------------------------------------ the Capitol

F1, F2, F3, F4 = 6.4, 16.4, 19.0, 20.9  # the floor of the columns, their heads, the cornice, the rail


def _capitol(M, S, fine) -> None:
    hall, core = _even(HALL), _even(CORE)
    base = hall.buffer(.30, join_style="mitre")
    _low_storey(M, S, base, fine)
    M.level(_path(S, base), S.y + F1, LEVEL)
    gables = [shapely.box(E1 - 1, s * 89.2 - 12.05, E2 + .1, s * 89.2 + 12.05) for s in (-1, 1)] + [shapely.box(14, -12, 18.8, 12)]
    _capitol_columns(M, S, fine)
    # the great storey: tall windows under gables, square ones over them, flat columns between
    for W in _walls(M, S, core):
        mid = (np.array(W.p) + W.q) / 2
        behind = min(shapely.Point(mid).distance(hall.exterior), 9) > .6  # (free columns stand before it)
        if W.L < 2.6:
            W.plate(shapely.box(0, F1, W.L, F2), 0, 0, BLANK)
            continue
        old = (26 < abs(mid[1]) < 53.2 or abs(mid[1]) < 1 and mid[0] < 30) and abs(W.n @ S.e) > .9  # (the oldest parts have wide bays, and an arched window under a round one in the middle of each side)
        n, b, xs = _bays(W, 5.5 if old and not behind else 6.8 if old else 3.45, .5 if W.L > 9 else 0)
        door = behind and mid[0] < 30 and (abs(mid[1]) < 1 or abs(abs(mid[1]) - 89.2) < 1)
        w, wins = min(1.45, b * .42), []
        for i, x in enumerate(xs):
            if door and abs(x - W.L / 2) < b * .6:
                if abs(x - W.L / 2) < .5 or i == n // 2:
                    wins.append((W.L / 2, 2.6, F1 + .02, F1 + 5.4, "", True))
                continue
            if old and (i == n // 2 or behind):
                wins += [(x, 2.2, 7.6, 11.9, "", True), (x, 1.7, 13.0, 14.7, "", True)]
                continue
            wins += [(x, w, 8.1, 11.5, "sp"[i % 2] if W.L > 9 else "p", False), (x, w * .95, 13.0, 14.6, "", False)]
        holes = [round_(x, q, a, c) if r else shapely.box(x - q / 2, a, x + q / 2, c) for x, q, a, c, _, r in wins]
        W.plate(shapely.box(0, F1, W.L, F2).difference(shapely.union_all(holes)), 0, -.5, BLANK)
        for x, q, a, c, head, r in wins:
            _window(W, x, q, a, c, head, .5, fine, r, (2, 4 if c - a > 2 else 2), .34 if r else .2)
        for i in range(n + 1):
            x = min(max(xs[0] - b / 2 + b * i, .5), W.L - .5)
            if door and abs(x - W.L / 2) < 1.9:
                continue
            _flat_column(W, x, F1, F2, .92, .30, fine=fine)
        W.box(0, W.L, F1, F1 + .55, 0, .12, TRIM)
        if fine and not behind:
            W.box(0, W.L, 12.35, 12.5, 0, .08, TRIM)
    _lid(M, S, hall, F2 + .01, F3 - .02)
    _beam(M, S, hall, F2, F3 - F2, fine)
    for W in _walls(M, S, hall, .5):
        if not any(g.contains(shapely.Point((np.array(W.p) + W.q) / 2)) for g in gables):
            _rail(W, F3, F4 - F3, z=-.35, fine=fine, every=3.6, post=.55, step=.5 if W.p[0] < 40 else 1.0)
    for s in (-1, 1):
        _gable(M, S, E1, s * 89.2 - 12, s * 89.2 + 12, F3, 4.6, F3 - F2, 24, fine, 13)
        _wing_stair(M, S, s * 89.2, fine)
        c, r = (s * 89.2 - 15, s * 89.2 + 15), 23.2  # the glazed roof over the chamber
        q = [((26, c[0]), 19), ((82, c[0]), 19), ((82, c[1]), 19), ((26, c[1]), 19)]
        a, b = ((36, s * 89.2), r), ((72, s * 89.2), r)
        for face in ([q[0], q[1], b, a], [q[1], q[2], b], [q[2], q[3], a, b], [q[3], q[0], a]):
            _slope(M, S, face, PITCHED)
        _saucer(M, S, s * 38.7, fine)
    _gable(M, S, 15.3, -11.95, 11.95, F3, 4.6, F3 - F2, 33, fine, 3)
    _middle_stair(M, S, fine)
    _terrace(M, S, fine)
    with wearing(M, BLANK=IRONWHITE, TRIM=IRONWHITE, LEVEL=IRONWHITE):
        _dome(M, S, fine)


def _low_storey(M, S, g, fine) -> None:
    """The ground floor in deep-jointed blocks: open arches under the porches, windows elsewhere, and another row below where the hill falls away."""
    for W in _walls(M, S, g):
        mid, front = (np.array(W.p) + W.q) / 2, W.n @ S.e < -.9
        arched = front and (mid[0] < 20 or mid[0] < 30 and 53 < abs(mid[1]) < 67) or W.L < 4
        stairs = front and (abs(mid[1]) < 1 and mid[0] < 16 or abs(abs(mid[1]) - 89.2) < 1 and mid[0] < 9)
        n, b, xs = _bays(W, 3.3 if arched else 5.5 if 26 < abs(mid[1]) < 53.2 and abs(W.n @ S.e) > .9 else 3.45)
        west = mid[0] > 32
        holes = []
        if W.L > 2.6 and not stairs:
            holes = [round_(x, 1.9, .05, 4.5) for x in xs] if arched else [shapely.box(x - .72, 1.7, x + .72, 4.3) for x in xs]
        cut = shapely.union_all(holes) if holes else None
        wall = shapely.box(0, -12.5 if west else -1.5, W.L, F1 - .4)
        W.plate(wall.difference(cut) if holes else wall, 0, -1.3 if arched else -.55, BLANK)
        for x in xs if holes else ():
            if arched:
                W.flat(round_(x, 1.9, .05, 4.5), -1.28, GLASS)
            else:
                _window(W, x, 1.44, 1.7, 4.3, "", .55, fine, panes=(2, 4), frame=0)
        _blocks(W, .75, F1 - .45, cut, .82, fine)
        W.box(0, W.L, -12.5 if west else -1.5, .7, 0, .22, BLANK, top=.08)
        W.box(-.2, W.L + .2, F1 - .42, F1 - .02, 0, .26, TRIM)


def _capitol_columns(M, S, fine) -> None:
    """All that stand free, those before the eastern square first: they get the best capitals."""
    put = lambda u, v, rich=False, flutes=0, r=.47, n=14: _column(M, S, u, v, F1, F2, r, fine, flutes=flutes, rich=rich, plinth=.85, n=n)
    for i in range(8):  # the porch in the middle
        v = 11.35 * (2 * i / 7 - 1)
        put(15.95, v, True)
        put(19.6, v, n=10)
    for s in (-1, 1):
        for i in range(4):
            put(19.35, s * (14.75 + 3.3 * i))
        put(22.4, s * 24.7)
        for i in range(8):  # the wings': fluted
            v = s * 89.2 + 11.35 * (2 * i / 7 - 1)
            put(E1 + .62, v, True, 24)
            if i in (0, 1, 6, 7):
                put(E2 + .62, v, False, 24)
        for i in range(3):
            for k in (-1, 1):
                put(E2 + .62, s * 89.2 + k * (14.6 + 3.15 * i), False, 24)
        put(E2 + 3.4, s * 110.25)
        for i in range(4):  # the passages between, set back
            put(29.4, s * (54.9 + 3.55 * i))
        for i in range(12):  # north and south
            put(32.95 + 37 * i / 11, s * 113.55, n=10)
        for i in range(10):  # west
            put(91.35, s * (73.05 + 31.8 * i / 9), n=10)
        for v in (1.9, 5.7, 7.6, 11.4, 13.3, 15.9):
            put(95.35, s * v, n=12)


def _wing_stair(M, S, v, fine) -> None:
    """The stairs of a wing: two broad flights with a landing, between blocks with lamps on them."""
    half = F1 / 2
    _stair(M, S, (-11.9, v - 13.4), (-11.9, v + 13.4), 20, .52, 0, half, -1.5)
    _block(M, S, -1.5, .6, v - 13.4, v + 13.4, -1.5, half, LEVEL)
    _stair(M, S, (-.6, v - 10.0), (-.6, v + 10.0), 20, .43, half, F1, 0)
    for s in (-1, 1):
        a, b = sorted((v + s * 13.3, v + s * 15.5))
        _block(M, S, -11.6, -.1, a, b, -1.5, half + .35, BLANK, .32)
        a, b = sorted((v + s * 10.0, v + s * 11.8))
        _block(M, S, -.4, E1 - .3, a, b, -1.5, F1 + .02, BLANK, .32)
        W = Wall(M, S, *(((-.4, v + 11.8), (E1 - .4, v + 11.8)) if s > 0 else ((E1 - .4, v - 11.8), (-.4, v - 11.8))))
        W.plate(round_(4.6, 3.2, .05, 4.7).buffer(.35).difference(round_(4.6, 3.2, 0, 4.7)).intersection(shapely.box(0, 0, 9, 9)), .1, 0, TRIM)
        W.flat(round_(4.6, 3.2, .05, 4.7), .03, GLASS)
        for u, y in ((-10.4, half + .35), (.6, F1)):
            _lamp(M, S, u, v + s * (14.4 if u < 0 else 10.9), y, fine)
        if fine:
            _rail(Wall(M, S, (0, a), (0, b)), F1, 1.0, z=0, every=9)
            _rail(W, F1, 1.0, z=-.35, every=3)
        for k in (-1, 1):  # the parapet between the columns beside the porch
            q = sorted((v + k * 12.3, v + k * 21.4))
            _rail(Wall(M, S, (E2, q[0]), (E2, q[1])), F1, .95, z=-.25, fine=fine and s > 0, every=3.05) if s > 0 else None


def _middle_stair(M, S, fine) -> None:
    _stair(M, S, (.3, -10.3), (.3, 10.3), 40, .372, 0, F1, -1.5)
    for s in (-1, 1):
        a, b = sorted((s * 10.3, s * 13.6))
        _block(M, S, .6, 6.2, a, b, -1.5, 2.9, BLANK, .3)
        _block(M, S, 6.2, 15.2, a, b, -1.5, F1 + .02, BLANK, .32)
        _lamp(M, S, 2.4, s * 11.9, 2.9, fine)
        W = Wall(M, S, *(((6.2, 13.6), (15.0, 13.6)) if s > 0 else ((15.0, -13.6), (6.2, -13.6))))
        W.flat(round_(4.6, 3.0, .05, 4.6), .03, GLASS)
        for k, (p, q) in enumerate((((6.4, a), (6.4, b)), (W.a, None))):  # railings of iron
            V = Wall(M, S, p, q) if q else W
            for y in (F1 + .12, F1 + 1.0):
                V.box(0, V.L, y - .03, y + .03, -.22, -.17, IRON)
            for x in np.arange(.1, V.L, .16) if fine else ():
                V.flat(shapely.box(x - .014, F1, x + .014, F1 + 1), -.19, IRON)


def _lamp(M, S, u, v, y, fine) -> None:
    """A lamp post of bronze with five globes."""
    c = S.w(u, v)
    with wearing(M, IRON=BRONZE):
        o.lathe(M, c, [(.42, S.y + y), (.42, S.y + y + .3), (.16, S.y + y + .6), (.10, S.y + y + 1.2), (.07, S.y + y + 3.0), (.16, S.y + y + 3.1), (.05, S.y + y + 3.4)], 8 if fine else 5, IRON)
        for i in range(4 if fine else 0):
            a = i * TAU / 4
            M.bar((c[0], S.y + y + 2.7, c[1]), (c[0] + .6 * math.cos(a), S.y + y + 2.95, c[1] + .6 * math.sin(a)), .05, .05, K.ROD, IRON)
    with wearing(M, TRIM=(K.PLASTER, "#f1eee2", 0)):
        for i in range(5 if fine else 1):
            q, h = (c, 3.4) if not i else ((c[0] + .6 * math.cos(i * TAU / 4), c[1] + .6 * math.sin(i * TAU / 4)), 2.95)
            o.lathe(M, q, [(.17 * math.sin(t), S.y + y + h + .17 - .17 * math.cos(t)) for t in np.linspace(.1, math.pi, 6)], 8, TRIM, crease=3)


def _saucer(M, S, v, fine) -> None:
    """The low domes on both sides of the great one, over the old chambers."""
    c, y, n = S.w(53.0, v), S.y, 48 if fine else 16
    o.lathe(M, c, [(12.0, y + 18.9), (12.0, y + 20.6), (12.4, y + 20.8), (12.4, y + 21.2), (11.4, y + 21.3)], n, TRIM, crease=.3)
    o.lathe(M, c, [(11.5, y + 21.2), *((11.4 * math.cos(t), y + 21.3 + 3.6 * math.sin(t)) for t in np.linspace(.05, 1.38, 8))], n, SHEET, crease=1)
    o.lathe(M, c, [(2.7, y + 24.4), (2.7, y + 25.2), (2.3, y + 25.3), (2.3, y + 27.0), (2.8, y + 27.2), (2.8, y + 27.5), (0, y + 28.3)], 16, TRIM, crease=.3)
    for i in range(12 if fine else 0):
        a = i * TAU / 12
        p, q = [(53.0 + 2.34 * math.cos(a - k), v + 2.34 * math.sin(a - k)) for k in (-.16, .16)]
        W = Wall(M, S, p, q)
        W.flat(shapely.box(0, 25.45, W.L, 26.8), 0, GLASS)


def _terrace(M, S, fine) -> None:
    """West, where the hill falls eleven metres to the Mall: a terrace on arches before the middle, and a great flight on each side of it."""
    y, low, u0, u1 = -.6, -12.5, 92, 121
    M.level([S.w(*p) for p in ((u0, -22), (u1, -22), (u1, 22), (u0, 22))], S.y + y, LEVEL)
    M.level([S.w(*p) for p in ((u0, 22), (108, 22), (108, 40), (u0, 40))], S.y + y, LEVEL)
    M.level([S.w(*p) for p in ((u0, -40), (108, -40), (108, -22), (u0, -22))], S.y + y, LEVEL)
    W = Wall(M, S, (u1, 22), (u1, -22))
    xs = [W.L * (i + .5) / 9 for i in range(9)]
    holes = [round_(x, 2.6, -10.4, -4.6) for x in xs]
    W.plate(shapely.box(0, low, W.L, y).difference(shapely.union_all(holes)), 0, -.8, BLANK)
    for x in xs:
        _window(W, x, 2.6, -10.4, -4.6, "", .8, fine, True, (4, 5), .3)
        if fine:
            for s in (-1, 1):
                _flat_column(W, x + s * 2.1, -11.2, -3.0, .6, .3, fine=fine)
    W.box(0, W.L, low, -11.2, 0, .5, TRIM)
    W.box(-.4, W.L + .4, -3.0, -1.4, 0, .5, TRIM)
    W.box(-.6, W.L + .6, -1.4, y, 0, .95, TRIM)
    _rail(W, y, 1.2, z=.3, fine=fine)
    for s in (-1, 1):
        a, b = sorted((s * 22, s * 40))
        _stair(M, S, (132, b - .6), (132, a + .6), 64, 24 / 64, low + .9, y, low)
        side = lambda u, v, w: Wall(M, S, *(((u, v), (w, v)) if s > 0 else ((w, v), (u, v))))
        V = side(u0, s * 40, 108)
        V.plate(shapely.box(0, low, V.L, y), 0, 0, BLANK)
        V.ledge(y, .5, .4)
        _rail(V, y, 1.2, fine=fine)
        V = side(108, s * 22, u1)  # the terrace's own side, over the flight
        V.plate(shapely.box(0, low, V.L, y), 0, 0, BLANK)
        _rail(V, y, 1.2, fine=fine)
        for v in (s * 39.6, s * 22.8):  # and the walls the flights run between
            for i in range(8):
                f = lambda k: y - (y - low - .9) * k / 8
                _block(M, S, 108 + 3 * i, 111 + 3 * i, v - .5, v + .5, low, f(i) + .75, BLANK, .25)


def _facets(M, S, r, n=36, turn=0.0) -> list:
    """The sides of a drum round the dome's axis, as walls."""
    a = turn - np.arange(n + 1) * TAU / n
    P = [(HEART + r * math.cos(t), r * math.sin(t)) for t in a]
    return [Wall(M, S, p, q) for p, q in zip(P, P[1:])]


def _hoop(M, c, S, r, y, h, n, fine, posts=36) -> None:
    """A balustrade round a drum."""
    at = lambda a, q=r: (c[0] + q * math.cos(a), c[1] + q * math.sin(a))
    for a, b, t in ((0, .2, .2), (.84, 1, .22)):
        o.lathe(M, c, [(r - t, S.y + y + h * a), (r + t, S.y + y + h * a), (r + t, S.y + y + h * b), (r - t, S.y + y + h * b), (r - t, S.y + y + h * a)], n, TRIM, crease=.3)
    if not fine:
        return o.lathe(M, c, [(r, S.y + y), (r, S.y + y + h)], n, TRIM)
    k = max(1, round(TAU * r / posts / .5) - 1)
    for i in range(posts):
        a = i * TAU / posts
        M.box(at(a), (-math.sin(a), math.cos(a)), (.32, .26), S.y + y, S.y + y + h * 1.04, TRIM)
        for j in range(k):
            t = a + (j + 1) * TAU / posts / (k + 1)
            o.lathe(M, at(t), [(.08, S.y + y + h * .2), (.13, S.y + y + h * .4), (.06, S.y + y + h * .84)], 4, TRIM, crease=2)


def _dome(M, S, fine) -> None:
    """Of cast iron painted white: a skirt, thirty-six columns round a drum, a second drum with tall windows, a crown of brackets, the shell with its ribs, the little temple and the statue."""
    c, y, n = S.w(HEART, 0), S.y, 60 if fine else 36
    turn = lambda p, crease=.3, sides=n: o.lathe(M, c, [(r, y + h) for r, h in p], sides, TRIM, crease=crease)
    a, b = 21.0, 11.6
    eight = shapely.Polygon([(HEART + u, v) for u, v in ((a, b), (b, a), (-b, a), (-a, b), (-a, -b), (-b, -a), (b, -a), (a, -b))])
    for W in _walls(M, S, eight):
        W.plate(shapely.box(0, 18.9, W.L, 24.6), 0, 0, BLANK)
        W.box(0, W.L, 18.9, 21.4, 0, .35, TRIM, top=.2)
    o.moulding(M, _path(S, eight), [(0, y + 24.3), (.2, y + 24.4), (.55, y + 24.9), (.55, y + 25.3), (-3, y + 25.5)], True)
    turn([(20.4, 24.6), (20.4, 25.6), (20.1, 25.8), (19.5, 26.4), (19.1, 27.0), (18.95, 27.4), (18.95, 27.85), (14.0, 27.9)], .45)
    # the ring of columns, and the drum behind it with a window to each gap
    six = 36
    half = math.pi / six
    for W in _facets(M, S, 14.9):
        m = W.L / 2
        w, g = 1.35, round_(m, 1.35, 28.9, 34.6)
        W.plate(shapely.box(0, 27.8, W.L, 36.2).difference(g), 0, -.4, BLANK)
        _window(W, m, w, 28.9, 34.6, "", .4, fine, True, (3, 6), .16)
        if fine:
            W.box(-.32, .32, 27.9, 36.0, 0, .35, TRIM)
    for i in range(six):
        t = 2 * half * i
        way = np.array(S.w(math.cos(t), math.sin(t))) - S.w(0, 0)
        _column(M, S, HEART + 17.95 * math.cos(t), 17.95 * math.sin(t), 27.9, 36.0, .43, fine, d=way, n=10)
    turn([(14.8, 36.0), (18.4, 36.0), (18.4, 36.5), (18.5, 36.5), (18.5, 36.9), (18.35, 36.95), (18.35, 37.3), (18.6, 37.35), (18.6, 37.5), (19.35, 37.55), (19.35, 37.8), (19.6, 38.0), (19.6, 38.15), (15.0, 38.2)])
    if fine:
        for W in _facets(M, S, 18.5, 108):
            W.box(W.L * .28, W.L * .72, 37.18, 37.52, -.05, .62, TRIM)
    turn([(18.85, 38.1), (18.85, 38.35), (15, 38.35)])
    _hoop(M, c, S, 18.55, 38.3, 1.25, n, fine)
    # the second drum: arched windows between flat columns, then the brackets
    for W in _facets(M, S, 15.75):
        m = W.L / 2
        g = round_(m, 1.2, 41.6, 45.2)
        W.plate(shapely.box(0, 38.2, W.L, 46.6).difference(g), 0, -.45, BLANK)
        _window(W, m, 1.2, 41.6, 45.2, "", .45, fine, True, (3, 5), .16)
        for s, x in ((-1, W.L), (1, 0.0)):
            W.box(*sorted((x, x + s * .42)), 40.9, 46.2, 0, .38, TRIM)
            W.box(*sorted((x, x + s * .52)), 45.7, 46.2, 0, .5, TRIM)
            W.box(*sorted((x, x + s * .5)), 39.0, 40.9, 0, .45, TRIM)
        W.box(0, W.L, 40.6, 40.9, 0, .3, TRIM)
    turn([(15.7, 46.2), (16.25, 46.2), (16.25, 46.6), (16.35, 46.7), (17.1, 46.8), (17.1, 47.05), (17.4, 47.3), (17.4, 47.45), (15.4, 47.7)])
    if fine:
        for W in _facets(M, S, 16.2, 108):
            W.box(W.L * .28, W.L * .72, 46.42, 46.78, -.05, .6, TRIM)
    turn([(15.1, 47.6), (15.1, 49.6), (15.5, 49.75), (15.5, 50.1), (14.9, 50.3), (14.2, 51.5), (13.9, 51.6), (13.9, 51.9), (13.4, 52.0)], .35)
    for W in _facets(M, S, 15.05, 36, half):
        m = W.L / 2
        W.box(m - .42, m + .42, 47.6, 48.3, 0, 1.15, TRIM)
        W.box(m - .36, m + .36, 48.3, 49.7, 0, .75, TRIM, top=.2)
        W.box(m - .46, m + .46, 49.6, 50.15, 0, .85, TRIM)
    # the shell, in rings of plates that lie one over the other, a rib to every column and an eight-sided window between two ribs
    R, H, y0 = 13.4, 13.7, 52.0
    at = lambda h: R * math.sqrt(max(1 - ((h - y0) / H) ** 2, 0))
    top = y0 + H * math.sqrt(1 - (5.3 / R) ** 2)
    k = 13 if fine else 7
    H_ = [y0 + H * math.sin(t) for t in np.linspace(0, math.asin((top - y0) / H), k + 1)]
    shell = [(at(H_[0]), H_[0])]
    for h0, h1 in zip(H_, H_[1:]):
        shell += [(at(h0) + .07, h0 + .02), (at(h1), h1)] if fine else [(at(h1), h1)]
    o.lathe(M, c, [(r, y + h) for r, h in shell], n, TRIM, crease=.45 if fine else 1)
    if fine:
        o.great_ribs(M, c, [(at(h), y + h) for h in H_], six, .30, .22, TRIM, 0)
        for i in range(six):
            t = 2 * half * (i + .5)
            way, side = np.array([math.cos(t), math.sin(t)]), np.array([-math.sin(t), math.cos(t)])

            def P(x, h, out):
                e = np.array([at(h) + out, h + out * .35])
                q = np.array(c) + way * e[0] + side * x
                return float(q[0]), y + float(e[1]), float(q[1])
            eye = [(-.42, 55.6), (-.22, 55.3), (.22, 55.3), (.42, 55.6), (.42, 57.1), (.22, 57.4), (-.22, 57.4), (-.42, 57.1)]
            big = [(x * 1.55, 56.35 + (h - 56.35) * 1.32) for x, h in eye]
            f = (way[0] * .93, .36, way[1] * .93)
            quad(M, [P(*q, .16) for q in eye], f, GLASS)
            for j in range(8):
                m = (j + 1) % 8
                quad(M, [P(*eye[j], .34), P(*eye[m], .34), P(*big[m], .34), P(*big[j], .34)], f, TRIM)
                e = np.array(big[j]) + big[m] - np.array([0, 112.7])
                quad(M, [P(*big[j], .34), P(*big[m], .34), P(*big[m], -.1), P(*big[j], -.1)], (side[0] * e[0], e[1], side[1] * e[0]), TRIM)
                quad(M, [P(*eye[j], .34), P(*eye[m], .34), P(*eye[m], .1), P(*eye[j], .1)], (-side[0] * e[0], -e[1], -side[1] * e[0]), TRIM)
            for h, r in ((54.35, .38), (58.35, .26)):  # what is carved over and under it
                o.lathe(M, tuple(np.array(c) + way * (at(h) + .08)), [(.05, y + h - r * 1.3), (r, y + h - r * .3), (r * .8, y + h + r * .5), (.05, y + h + r * 1.3)], 6, TRIM, crease=2)
    # the temple on top
    turn([(5.2, top - .2), (5.75, top), (5.75, top + .35), (3.9, top + .4)], .3, 36)
    _hoop(M, c, S, 5.4, top + .3, 1.15, 36, fine, 12)
    turn([(4.3, top + .3), (4.2, 66.3), (4.0, 67.6), (4.25, 68.0), (4.25, 68.3), (3.75, 68.5), (3.75, 69.3), (3.9, 69.4), (3.9, 69.7), (2, 69.75)], .4, 36)
    for i in range(12):
        t = TAU * i / 12
        way = np.array(S.w(math.cos(t), math.sin(t))) - S.w(0, 0)
        _column(M, S, HEART + 3.35 * math.cos(t), 3.35 * math.sin(t), 69.7, 74.5, .27, fine, d=way, n=10)
        if fine:
            M.box(S.w(HEART + 3.6 * math.cos(t), 3.6 * math.sin(t)), way, (.42, .17), y + 74.7, y + 75.5, TRIM)
    turn([(2.35, 69.6), (2.35, 74.6)], .3, 24)
    for W in _facets(M, S, 2.37, 12, math.pi / 6):
        W.flat(round_(W.L / 2, .5, 70.2, 73.8), .03, GLASS)
    turn([(2.3, 74.5), (3.6, 74.5), (3.6, 74.8), (3.5, 74.85), (3.5, 75.4), (4.2, 75.6), (4.3, 75.9), (4.3, 76.1), (2, 76.3)], .3, 36)
    with wearing(M, TRIM=BRONZE):
        turn([(2.75, 76.2), (2.75, 76.5), (2.3, 77.0), (1.75, 77.5), (1.35, 78.3), (1.15, 79.3), (1.3, 79.5), (1.45, 79.6), (1.45, 80.2), (1.3, 80.35), (1.25, 80.7), (1.0, 81.3), (.6, 81.7)], .5, 20)
        for i in range(12 if fine else 0):
            t = TAU * i / 12
            p, q = [(c[0] + r * math.cos(t), y + h, c[1] + r * math.sin(t)) for r, h in ((2.45, 77.0), (1.25, 79.3))]
            M.bar(p, q, .22, .22, K.HEWN, TRIM)
        o.carved(M, "n0" if fine else "f0", c, y + 81.65, tuple(-S.e), (6.0, 5.95, 6.0))


# ------------------------------------------------------------------------------------------------ the White House

G1, G2, G3, G4 = 4.5, 14.2, 16.2, 17.9  # over the south lawn: the floor of the columns, their heads, the cornice, the rail; the north lawn lies three metres up


def _white_house(M, S, fine) -> None:
    axis, r, R = BOW
    body, roof = _house(0, r), _house(.35, R + .15)
    for W in _walls(M, S, body, .2):
        bow = W.L < 3
        mid = (np.array(W.p) + W.q) / 2
        north, south = W.n @ S.e < -.9, not bow and W.n @ S.e > .9
        if bow:
            continue
        if south and W.L < 30:
            n = 4
            xs = [(W.L if mid[1] < 0 else 0) + (1 if mid[1] > 0 else -1) * v for v in (3.0, 7.6, 12.2, 16.8)]  # counted from the bow
        elif north:
            n = 11
            xs = [W.L * (i + .5) / n for i in range(n)]
        else:
            n = 5
            xs = [W.L * (i + .5) / n for i in range(n)]
        b = 4.6
        wins = []
        for i, x in enumerate(xs):
            door = north and i == n // 2
            fan = not north and not south and i == n // 2
            wins += [] if north else [(x, 1.4, 1.1, 3.2, "", False)]  # (to the north that floor lies under the lawn)
            wins += [(x, 2.3, G1 + .02, G1 + 4.6, "", True)] if door else [(x, 1.45, 5.6, 9.0, "ps"[i % 2], False)]
            wins += [(x, 1.4, 11.2, 13.1, "", False)]
            if fan:
                wins[-2:] = [(x, 1.45, 5.6, 9.0, "p", False), (x, 3.0, 11.0, 13.2, "", True)]
        holes = shapely.union_all([round_(x, w, a, c) if t else shapely.box(x - w / 2, a, x + w / 2, c) for x, w, a, c, _, t in wins])
        W.plate(shapely.box(0, -1.5, W.L, G2 + .1).difference(holes), 0, -.45, BLANK)
        for x, w, a, c, head, t in wins:
            _window(W, x, w, a, c, head, .45, fine, t, (3 if w < 2 else 4, 4), .2)
        if north:
            _entrance(W, W.L / 2, fine)
        else:
            _blocks(W, .5, G1 - .4, shapely.union_all([shapely.box(x - .95, .9, x + .95, 3.45) for x in xs]), .72, fine)
            edges = sorted({0.5, W.L - .5, *((p + q) / 2 for p, q in zip(sorted(xs), sorted(xs)[1:]))})
            for x in edges:
                _flat_column(W, x, G1, G2, .85, .22, "ionic", fine)
        W.box(0, W.L, G1 - .38, G1 - .02, 0, .22, TRIM)
        W.box(0, W.L, 10.35, 10.55, 0, .10, TRIM) if fine else None
    _bow(M, S, fine)
    _lid(M, S, roof, G2 + .02, G3 - .02)
    _beam(M, S, roof, G2, G3 - G2, fine, .55)
    for W in _walls(M, S, roof, .2):
        mid = (np.array(W.p) + W.q) / 2
        if mid[0] < 13 and abs(mid[1]) < 1:
            for a, b in ((0, W.L / 2 - 8.3), (W.L / 2 + 8.3, W.L)):
                _rail(W, G3, G4 - G3, a, b, z=-.3, fine=fine, every=4.6, post=.6)
        else:
            _rail(W, G3, G4 - G3, z=-.3, fine=fine, every=4.6, post=.6 if W.L > 3 else .12)
    # the top floor stands back behind the rail, under a low hipped roof
    q = shapely.box(16.2, -22.5, 35.8, 22.5)
    for W in _walls(M, S, q):
        n, b, xs = _bays(W, 4.6)
        W.plate(shapely.box(0, G3 - .1, W.L, 19.5).difference(shapely.union_all([shapely.box(x - .6, 17.3, x + .6, 18.9) for x in xs])), 0, -.3, BLANK)
        for x in xs:
            _window(W, x, 1.2, 17.3, 18.9, "", .3, fine, False, (2, 2), .14)
        W.box(-.5, W.L + .5, 19.4, 19.7, -.1, .5, TRIM)
    lid, a, b = [(15.7, -23), (36.3, -23), (36.3, 23), (15.7, 23)], ((26, -14), 21.3), ((26, 14), 21.3)
    with wearing(M, PITCHED=(K.SLATE, "#8e8f8d", 0)):
        q = [(p, 19.7) for p in lid]
        for f in ([q[0], q[1], a], [q[1], q[2], b, a], [q[2], q[3], b], [q[3], q[0], a, b]):
            _slope(M, S, f, PITCHED)
    for u, vs in ((18.0, (-12.6, -6.9, 6.6, 12.7)), (32.8, (-12.4, -4.5, 4.7, 12.7))):
        for v in vs:
            _block(M, S, u - 1.1, u + 1.1, v - .95, v + .95, 16, 22.9, BLANK, .3)
            for s in (-.45, .45) if fine else ():
                o.lathe(M, S.w(u + s, v), [(.24, S.y + 22.9), (.2, S.y + 23.4), (.1, S.y + 23.4)], 8, TRIM, crease=.5)
    _north_porch(M, S, fine)
    _west_walk(M, S, fine)


def _entrance(W, x, fine) -> None:
    """The north door: side lights, a fan over it, swags and a broad frame."""
    for s in (-1, 1):
        W.box(*sorted((x + s * 1.45, x + s * 1.75)), G1, G1 + 3.5, 0, .3, TRIM)
        W.flat(shapely.box(*sorted((x + s * 1.8, x + s * 2.25))[:1], G1 + .8, sorted((x + s * 1.8, x + s * 2.25))[1], G1 + 3.3), .02, GLASS)
        W.box(*sorted((x + s * 2.3, x + s * 2.6)), G1, G1 + 3.5, 0, .3, TRIM)
    with wearing(W.M, TIMBER=(K.PLASTER, "#e9e5da", 0)):
        W.flat(shapely.box(x - 1.0, G1 + .02, x + 1.0, G1 + 2.9), -.36, TIMBER)
    W.plate(round_(x, 5.6, G1 + 3.5, G1 + 6.3).difference(round_(x, 4.9, G1 + 3.5, G1 + 5.95)).intersection(shapely.box(x - 3, G1 + 3.5, x + 3, G1 + 9)), .22, 0, TRIM)


def _north_porch(M, S, fine) -> None:
    """A square porch one drives under: four columns before, two more on each side, a gable."""
    half = 7.75
    g = shapely.box(0, -half, 13.4, half)
    _block(M, S, .0, 13, -half - .25, half + .25, -1.5, G1, BLANK, .3)
    M.level([S.w(*p) for p in ((.0, -half - .2), (13, -half - .2), (13, half + .2), (.0, half + .2))], S.y + G1 + .02, LEVEL)
    _stair(M, S, (-2.6, -half + 1.6), (-2.6, half - 1.6), 8, .34, G1 - 1.7, G1 - .02, -1.5)
    for s in (-1, 1):
        _block(M, S, -2.7, .1, *sorted((s * (half - 1.6), s * (half + .25))), -1.5, G1 - .55, BLANK, .2)
    for u, v in [(.72, x) for x in (-6.95, -2.32, 2.32, 6.95)] + [(u, s * 6.95) for u in (4.6, 8.4) for s in (-1, 1)]:
        _column(M, S, u, v, G1, G2, .56, fine, "ionic", plinth=.3, d=(-S.e[1], S.e[0]), n=18)
    for s in (-1, 1):
        W = Wall(M, S, (12.8, -26.1), (12.8, 26.1))
        _flat_column(W, W.L / 2 + s * 6.95, G1, G2, 1.0, .3, "ionic", fine)
    M.level(_path(S, g), S.y + G2 + .04, TRIM, up=False)
    line = [S.w(12.9, -half), S.w(0, -half), S.w(0, half), S.w(12.9, half)]
    o.entablature(M, line, S.y + G2, G3 - G2, 0, False, False, 0, fine)
    if fine:
        for p, q in (((0, -half), (0, half)), ((0, half), (12.4, half)), ((12.4, -half), (0, -half))):
            _teeth(Wall(M, S, p, q), G2 + (G3 - G2) * .69, .22, .54, .55)
    _gable(M, S, 0, -half, half, G3, 3.1, G3 - G2, 17, fine)
    if fine:  # the lantern on its chain
        c = S.w(5.5, 0)
        o.lathe(M, c, [(.3, S.y + 8.6), (.5, S.y + 9.0), (.5, S.y + 10.3), (.15, S.y + 10.8), (.03, S.y + 11), (.03, S.y + G2)], 6, IRON)


def _bow(M, S, fine) -> None:
    """South: the wall swells out in a half round with three windows, and six columns stand round it on a floor of arches, a balcony hung between them."""
    axis, r, R = BOW
    c, y = S.w(axis, 0), S.y
    spot = lambda a, q: (axis + q * math.cos(a), q * math.sin(a))
    k = math.acos(1.4 / r)
    A = np.linspace(k, -k, 13)
    for i, (a, b) in enumerate(zip(A, A[1:])):
        W = Wall(M, S, spot(a, r), spot(b, r))
        m, lit = W.L / 2, i in (2, 3, 5, 6, 8, 9)
        side = W.L if i in (2, 5, 8) else 0.0  # each window is two flat sides broad
        x0, x1 = (W.L - .74, W.L) if side else (0, .74)
        full = shapely.box(0, -1.5, W.L, G2 + .1)
        if not lit:
            W.plate(full, 0, 0, BLANK)
            continue
        q = [(.4, 3.3), (5.0, 9.1), (10.9, 13.1)]
        W.plate(full.difference(shapely.union_all([shapely.box(x0, a0, x1, b0) for a0, b0 in q])), 0, -.3, BLANK)
        for a0, b0 in q:
            W.flat(shapely.box(x0, a0, x1, b0), -.28, GLASS)
            if fine:
                for t in np.linspace(a0, b0, 5)[1:-1]:
                    W.flat(shapely.box(x0, t - .03, x1, t + .03), -.23, TRIM)
                e = W.L - .74 if side else .74
                W.box(*sorted((e, e + (-.18 if side else .18))), a0, b0 + .18, 0, .1, TRIM)
                W.box(x0, x1, b0, b0 + .18, 0, .1, TRIM)
                W.flat(shapely.box(*((W.L - .04, a0, W.L, b0) if side else (0, a0, .04, b0))), -.22, TRIM)
        W.box(0, W.L, 9.35, 9.55, 0, .35, TRIM)
    # the floor of the porch, its arches, the columns, the balcony
    out = R + .85
    end = math.pi / 2 - .02
    n = 7
    for a, b in zip(np.linspace(end, -end, n + 1), np.linspace(end, -end, n + 1)[1:]):
        for t0, t1, u in zip(np.linspace(a, b, 4), np.linspace(a, b, 4)[1:], range(3)):
            W = Wall(M, S, spot(t0, out), spot(t1, out))
            arch = round_(W.L * (1.5 - u), W.L * 2.0, -2, 3.5)
            W.plate(shapely.box(0, -1.5, W.L, G1 - .38).difference(arch), 0, -.7, BLANK)
            _blocks(W, .3, G1 - .42, arch, .7, fine)
            W.box(-.01, W.L + .01, G1 - .4, G1, -.1, .2, TRIM)
    arcs = [S.w(*spot(t, out + .1)) for t in np.linspace(end, -end, 25)]
    M.level(arcs, y + G1, LEVEL)
    M.level(arcs, y + G1 - .4, TRIM, up=False)
    at = [math.radians(v) for v in (75, 45.5, 15.2, -15.2, -45.5, -75)]
    for t in at:
        way = np.array(S.w(math.cos(t), math.sin(t))) - S.w(0, 0)
        _column(M, S, *spot(t, R - .4), G1, G2, .52, fine, "ionic", plinth=.3, d=(-way[1], way[0]), n=18)
    ring = lambda q, h0, h1, kind=TRIM, m=24: [Wall(M, S, spot(a, q), spot(b, q)).box(0, 2 * q * math.sin(end / m), h0, h1, -.12, 0, kind) for a, b in zip(np.linspace(end, -end, m + 1), np.linspace(end, -end, m + 1)[1:])]
    deck = [S.w(*spot(t, R - .95)) for t in np.linspace(end, -end, 25)]
    M.level(deck, y + 10.1, LEVEL)
    M.level(deck, y + 9.8, TRIM, up=False)
    ring(R - .93, 9.8, 10.12)
    for q, h, o0 in ((R - 1.1, 10.1, 1.0), (out - .15, G1, 1.0)):
        ring(q, h + o0 - .05, h + o0, IRON)
        ring(q, h + .1, h + .14, IRON)
        for t in np.linspace(end, -end, 110) if fine else ():
            M.box(S.w(*spot(t, q - .06)), S.e, (.013, .013), y + h, y + h + o0, IRON)
    # two stairs curl up from the lawn to both ends of the porch
    for s in (-1, 1):
        m, lo, hi = 26, math.radians(22), math.radians(68)
        for i in range(m):
            a, b = s * (lo + (hi - lo) * i / m), s * (lo + (hi - lo) * (i + 1) / m)
            h = G1 * (i + 1) / m
            P = [spot(a, 10.6), spot(a, 12.9), spot(b, 12.9), spot(b, 10.6)]
            o.slab(M, [S.w(*p) for p in P], y - 1, y + h, BLANK, LEVEL)
            if fine or i % 3 == 0:
                for q in (10.7, 12.8):
                    M.box(S.w(*spot((a + b) / 2, q)), S.e, (.02, .02), y + h, y + h + 1, IRON)
            for q in (10.7, 12.8):
                p0, p1 = S.w(*spot(a, q)), S.w(*spot(b, q))
                M.bar((p0[0], y + h + 1 - G1 / m / 2, p0[1]), (p1[0], y + h + 1 + G1 / m / 2, p1[1]), .05, .05, K.ROD, IRON)
        P = [spot(s * math.radians(t), q) for t, q in ((68, 8.2), (68, 12.9), (82, 12.9), (82, 8.2))]
        o.slab(M, [S.w(*p) for p in P], y - 1, y + G1 - .01, BLANK, LEVEL)


def _west_walk(M, S, fine) -> None:
    """The low walk to the west wing: columns before a wall in their shade, looking south over the garden."""
    a, b, u0, u1, h = 26.1, 64.4, 22.9, 34.6, 4.3
    g = shapely.box(u0, a, u1, b)
    W = Wall(M, S, (31.4, b), (31.4, a))
    n, w, xs = _bays(W, 3.2)
    W.plate(shapely.box(0, -1.5, W.L, h).difference(shapely.union_all([shapely.box(x - .7, .3, x + .7, 3.1) for x in xs])), 0, -.3, BLANK)
    for x in xs:
        _window(W, x, 1.4, .3, 3.1, "", .3, fine, False, (2, 4), .16)
    for i in range(n + 1):
        v = min(max(b - w * i, a + .4), b - .4)
        _column(M, S, 34.2, v, .1, h, .22, fine, "doric", n=10)
    for p, q in (((u0, a), (u0, b)), ((u0, b), (31.4, b))):
        V = Wall(M, S, p, q)
        V.plate(shapely.box(0, -1.5, V.L, h), 0, 0, BLANK)
    M.level(_path(S, shapely.box(31, a, u1, b)), S.y + .12, LEVEL)
    M.level(_path(S, g), S.y + h, TRIM, up=False)
    o.entablature(M, [S.w(u0, a), S.w(u0, b), S.w(u1, b), S.w(u1, a)], S.y + h, .9, 0, False, False, 0, fine)
    M.level(_path(S, g), S.y + h + .88, LEVEL)
    for p, q in (((u0, a), (u0, b)), ((u0, b), (u1, b)), ((u1, b), (u1, a))):
        _rail(Wall(M, S, p, q), h + .9, .85, fine=fine, every=3.2, post=.3, step=.5)
    _block(M, S, 18.4, u0 + .1, 31, 43, -1.5, 6.6, BLANK, .5)
    V = Wall(M, S, (18.4, 31), (18.4, 43))
    for x in (2.2, 6.0, 9.8):
        _window(V, x, 1.3, 3.6, 5.6, "", -.02, fine, False, (2, 4), .16)


# ------------------------------------------------------------------------------------------------ the Lincoln Memorial

L1, L2, L3, L4 = 2.44, 15.85, 19.3, 24.3  # the floor, the columns' heads, the cornice, the top


def _lincoln(M, S, fine) -> None:
    long, deep = 28.65, 37.3
    out = lambda k: shapely.box(-k, -long - k, deep + k, long + k)
    for i, k in enumerate((2.1, 1.05, 0)):
        for W in _walls(M, S, out(k)):
            W.plate(shapely.box(0, -5 if not i else L1 * i / 3 - .02, W.L, L1 * (i + 1) / 3), 0, 0, TRIM)
        M.level(_path(S, out(k)), S.y + L1 * (i + 1) / 3, LEVEL)
    # thirty-six columns, and two in the doorway
    a, b, u1 = 1.42, 27.2, deep - 1.42
    spots = [(u, 2 * b * i / 11 - b) for u in (a, u1) for i in range(12)] + [(a + (u1 - a) * i / 7, s * b) for i in range(1, 7) for s in (-1, 1)]
    for u, v in spots:
        _column(M, S, u, v, L1, L2, 1.13, fine, "doric", 20, n=20)
    for s in (-1, 1):
        _column(M, S, 6.45, s * 2.47, L1, L2, 1.07, fine, "doric", 20, n=20)
    _chamber(M, S, fine)
    roof = out(-.35)
    _lid(M, S, roof, L2 + .01, L3 - .03)
    _temple_beam(M, S, roof, fine)
    # the attic, set far back: a plain wall with garlands and a crown of palm leaves
    top = shapely.box(5.0, -22.2, deep - 5.0, 22.2)
    for W in _walls(M, S, top):
        W.plate(shapely.box(0, L3 - .1, W.L, L4 - .1), 0, 0, BLANK)
        W.box(-.3, W.L + .3, L3 - .1, L3 + .55, 0, .3, TRIM, top=.1)
        W.box(-.2, W.L + .2, L4 - 1.0, L4 - .75, 0, .2, TRIM)
        W.box(-.55, W.L + .55, L4 - .55, L4 - .1, 0, .55, TRIM)
        n = round(W.L / 2.75)
        w = W.L / n
        for i in range(n if fine else 0):
            x = w * (i + .5)
            bow = [(x - w * .5 + w * j / 10, L3 + 3.45 - 1.0 * math.sin(math.pi * j / 10)) for j in range(11)]
            fat = [.10 + .20 * math.sin(math.pi * j / 10) for j in range(11)]
            W.plate(shapely.Polygon([(p, q + f) for (p, q), f in zip(bow, fat)] + [(p, q - f) for (p, q), f in zip(bow[::-1], fat[::-1])]), .22, 0, TRIM)
            W.plate(shapely.Point(w * i, L3 + 3.5).buffer(.33, quad_segs=3).intersection(shapely.box(0, 0, W.L, 99)), .30, 0, TRIM)
            W.box(w * i + .02 if not i else w * i - .14, w * i + .14, L3 + 2.1, L3 + 3.3, 0, .18, TRIM)
        k = round(W.L / 1.15)
        for i in range(k if fine else 0):
            x = W.L * (i + .5) / k
            W.plate(shapely.Polygon([(x - .32, L4 - .12), (x + .32, L4 - .12), (x + .40, L4 + .16), (x + .16, L4 + .42), (x, L4 + .52), (x - .16, L4 + .42), (x - .40, L4 + .16)]), .42, .22, TRIM)
            quad(M, [W.P(x - .32, L4 - .1, .22), W.P(x + .32, L4 - .1, .22), W.P(x, L4 + .5, .22)], tuple(-v for v in W.face), TRIM)
    M.level(_path(S, top), S.y + L4 - .1, LEVEL)
    for s, w in ((0, 6.6), (-15.6, 5.4), (15.6, 5.4)):  # skylights along the three halls
        e = L4 - .1
        for k in (-1, 1):
            _slope(M, S, [((7.5, s + k * w), e), ((deep - 7.5, s + k * w), e), ((deep - 7.5, s), e + 1.3), ((7.5, s), e + 1.3)], PITCHED)
        for u, t in ((7.5, -1), (deep - 7.5, 1)):
            quad(M, [(p[0], S.y + h, p[1]) for p, h in ((S.w(u, s - w), e), (S.w(u, s + w), e), (S.w(u, s), e + 1.3))], (S.e[0] * t, 0, S.e[1] * t), PITCHED)
    _approach(M, S, fine)


def _temple_beam(M, S, g, fine) -> None:
    """A Doric frieze, but for triglyphs pairs of wreaths over the columns; the names between them are left out."""
    h = L3 - L2
    prof = [(0, L2), (0, L2 + h * .36), (.10, L2 + h * .36), (.10, L2 + h * .41), (0, L2 + h * .42), (0, L2 + h * .78), (.14, L2 + h * .80), (.14, L2 + h * .84), (.85, L2 + h * .87), (.85, L2 + h * .95), (.98, L2 + h * .97), (.98, L3), (-.3, L3 + .02)]
    o.moulding(M, _path(S, g, 15), [(a, S.y + b) for a, b in prof], True)
    if not fine:
        return
    for W in _walls(M, S, g):
        n = 11 if W.L > 45 else 7
        w = (W.L - 2 * 1.07) / n
        for i in range(n + 1):
            x, y = 1.07 + w * i, L2 + h * .60
            for s in (-.36, .36):
                p = shapely.Point(x + s, y)
                W.plate(p.buffer(.46, quad_segs=4).difference(p.buffer(.26, quad_segs=3)), .10 if s < 0 else .14, 0, TRIM)
        k = round(W.L / 1.2)
        for i in range(k):  # flat blocks under the ledge
            x = W.L * (i + .5) / k
            W.box(x - .36, x + .36, L2 + h * .815, L2 + h * .865, .1, .78, TRIM)


def _chamber(M, S, fine) -> None:
    """The walls behind the columns, open in the middle of the front, and in the shade of the hall a figure in a great chair."""
    u0, u1, half, door = 5.35, 32.0, 21.9, 6.9
    for p, q in (((u0, -half), (u0, -door)), ((u0, door), (u0, half)), ((u0, half), (u1, half)), ((u1, half), (u1, -half)), ((u1, -half), (u0, -half))):
        W = Wall(M, S, p, q)
        W.plate(shapely.box(0, L1, W.L, L2 + .1), 0, 0, BLANK)
        W.box(0, W.L, L1, L1 + 1.1, 0, .22, TRIM, top=.08)
        W.box(0, W.L, L2 - .9, L2 - .1, 0, .2, TRIM)
    with wearing(M, BLANK=(K.STONE, "#b9ad95", .9), TRIM=(K.STONE, "#c2b7a1", WHOLE), LEVEL=(K.STONE, "#a08f84", 1.2)):
        for p, q in (((u0, -door), (u0 + 2.2, -door)), ((u0 + 2.2, door), (u0, door)), ((u0 + 2.2, -door), (u0 + 2.2, -9.1)), ((u0 + 2.2, 9.1), (u0 + 2.2, door)), ((27.8, -9.1), (27.8, 9.1))):
            W = Wall(M, S, *((q, p) if p[0] == u0 or q[0] == u0 else (p, q)))
            W = Wall(M, S, *((p, q) if p[0] == u0 or q[0] == u0 else (p, q)))
            g, inward = shapely.box(0, L1, W.L, L2 + 1.2), np.array(S.w(17, 0)) - W.a
            quad(M, [W.P(x, y, 0) for x, y in ((0, L1), (W.L, L1), (W.L, L2 + 1.2), (0, L2 + 1.2))], tuple(np.array([W.n[0], 0, W.n[1]]) * (1 if W.n @ inward > 0 else -1)), BLANK)
        for s in (-1, 1):  # screens of four columns to the side halls, and the walls of those
            for i in range(4):
                _column(M, S, 10.2 + 4.8 * i, s * 9.1, L1, L2 - 1.0, .78, fine, "ionic", d=S.e, n=16)
            W = Wall(M, S, *(((u0 + 2, 20.8), (28, 20.8)) if s < 0 else ((28, -20.8), (u0 + 2, -20.8))))
            quad(M, [(*S.w(u, s * 20.8)[:1], S.y + y, S.w(u, s * 20.8)[1]) for u, y in ((7, L1), (30, L1), (30, L2 + 1), (7, L2 + 1))], tuple(np.array([S.e[1], 0, -S.e[0]]) * s), BLANK)
            V = Wall(M, S, (7.5, s * 9.1), (27.8, s * 9.1))
            M.box(V.P(V.L / 2, 0)[::2], V.d, (V.L / 2, .7), S.y + L2 - 1.0, S.y + L2 + 1, TRIM, under=True)
        for v in (-21, 9.1):  # the ends of the side halls
            quad(M, [(S.w(29.9, v)[0], S.y + L1, S.w(29.9, v)[1]), (S.w(29.9, v + 11.9)[0], S.y + L1, S.w(29.9, v + 11.9)[1]), (S.w(29.9, v + 11.9)[0], S.y + L2 + 1, S.w(29.9, v + 11.9)[1]), (S.w(29.9, v)[0], S.y + L2 + 1, S.w(29.9, v)[1])], (-S.e[0], 0, -S.e[1]), BLANK)
        M.level([S.w(*p) for p in ((u0 - .1, -21.5), (31.5, -21.5), (31.5, 21.5), (u0 - .1, 21.5))], S.y + L1 + .03, LEVEL)
        M.level([S.w(*p) for p in ((u0 - .1, -21.5), (31.5, -21.5), (31.5, 21.5), (u0 - .1, 21.5))], S.y + L2 + .9, TRIM, up=False)
    _seated(M, S, 24.0, fine)


def _seated(M, S, u, fine) -> None:
    """Somebody of marble in a chair with straight arms: only a figure in the shade."""
    y, b = L1, 3.3
    with wearing(M, BLANK=(K.STONE, "#d9d5ca", WHOLE), TRIM=(K.STONE, "#dedacf", WHOLE)):
        _block(M, S, u - 2.6, u + 2.6, -2.5, 2.5, y, y + .5, TRIM)
        _block(M, S, u - 2.3, u + 2.3, -2.25, 2.25, y + .5, y + b, BLANK, .3)
        z = y + b
        _block(M, S, u + 1.3, u + 1.9, -1.75, 1.75, z, z + 4.0, TRIM, .2)
        _block(M, S, u - .5, u + 1.3, -1.0, 1.0, z, z + 1.9, TRIM)

        def limb(p, q, r0, r1, wide=1.0, m=14):
            """A round thing from here to there with round ends."""
            A, B = [np.array([S.w(a, v)[0], S.y + h, S.w(a, v)[1]]) for a, v, h in (p, q)]
            l = np.linalg.norm(B - A)
            d, t = (B - A) / l, np.arange(m + 1) * TAU / m
            e = np.array([-S.e[1], 0, S.e[0]]) - d * float(np.array([-S.e[1], 0, S.e[0]]) @ d)
            e /= np.linalg.norm(e)
            f = np.cross(d, e)
            cut = [(-r0 * math.cos(k), r0 * math.sin(k), -math.cos(k)) for k in np.linspace(.15, math.pi / 2, 4)] + [(l + r1 * math.sin(k), r1 * math.cos(k), math.sin(k)) for k in np.linspace(0, math.pi / 2 - .15, 4)]
            P = np.array([[A + d * h + (e * math.cos(k) * wide + f * math.sin(k)) * r for k in t] for h, r, _ in cut])
            N = np.array([[(e * math.cos(k) + f * math.sin(k)) * math.sqrt(1 - n * n) + d * n for k in t] for _, _, n in cut])
            turned = np.cross(P[3, 1] - P[3, 0], P[4, 0] - P[3, 0]) @ N[3, 0] > 0
            o.sheet(M, *((P, N) if not turned else (P[:, ::-1], N[:, ::-1])), TRIM)
        for s in (-1, 1):
            _block(M, S, u - 1.35, u + 1.5, *sorted((s * 1.05, s * 1.75)), z, z + 2.45, TRIM, .25)
            limb((u + .5, s * .52, z + 2.05), (u - 1.05, s * .62, z + 2.15), .62, .52)  # the thigh, the shin, the boot
            limb((u - 1.15, s * .62, z + 2.05), (u - .95 - .3 * (s > 0), s * .62, z + .35), .47, .34)
            limb((u - .95, s * .62, z + .22), (u - 1.85, s * .68, z + .18), .27, .22)
            limb((u + .62, s * .88, z + 4.25), (u + .38, s * 1.28, z + 3.0), .46, .40)  # the arm in its sleeve, the hand on the chair
            limb((u + .40, s * 1.30, z + 2.95), (u - .75, s * 1.36, z + 2.72), .39, .28)
            limb((u - .85, s * 1.36, z + 2.68), (u - 1.35, s * 1.36, z + 2.58), .24, .15, 1.3)
            limb((u + .1, s * .42, z + 3.9), (u - .1, s * .78, z + 1.9), .50, .52)  # the coat, open in front
            limb((u - .2, s * .95, z + 2.2), (u - .3, s * 1.0, z + .9), .34, .22)
        limb((u + .62, 0, z + 2.0), (u + .62, 0, z + 4.1), .90, .72, 1.2)
        limb((u + .2, -.5, z + 2.1), (u + .2, .5, z + 2.1), .55, .55)
        limb((u + .55, 0, z + 4.6), (u + .42, 0, z + 5.0), .34, .30)
        limb((u + .42, 0, z + 5.25), (u + .36, 0, z + 5.55), .37, .41, .88)
        limb((u + .34, 0, z + 5.16), (u + .27, 0, z + 5.08), .27, .22)


def _approach(M, S, fine) -> None:
    """The stairs in the middle of the east side, between two blocks with a tripod on each; then the broad flight from the terrace down to the pool, and the terrace's granite wall."""
    half = 14.6
    _stair(M, S, (-6.6, -half), (-6.6, half), 16, 6.7 / 16, 0, L1 + .01, -.8)
    for s in (-1, 1):
        a, b = sorted((s * half, s * (half + 3.1)))
        _block(M, S, -7.6, -.2, a, b, -1, L1 + .1, BLANK, .35)
        c, y = S.w(-5.6, s * (half + 1.55)), S.y + L1 + .1
        o.lathe(M, c, [(.95, y), (.95, y + .25), (.7, y + .4), (.62, y + 2.3), (1.0, y + 2.6), (1.12, y + 3.0), (1.0, y + 3.1), (.5, y + 3.35)], 16 if fine else 6, TRIM, crease=.5)
        for i in range(3 if fine else 0):
            t = i * TAU / 3 + .4
            M.box((c[0] + .85 * math.cos(t), c[1] + .85 * math.sin(t)), (math.cos(t), math.sin(t)), (.16, .13), y + .2, y + 2.7, TRIM)
    with wearing(M, BLANK=(K.STONE, "#b5aca0", .9), LEVEL=(K.STONE, "#bdb6aa", 1.2), TRIM=(K.STONE, "#c2bbb0", WHOLE)):
        _stair(M, S, (-24.5, -19.8), (-24.5, 19.8), 32, .45, -5.1, -.03, -7)
        M.level([S.w(*p) for p in ((-10.2, -19.8), (-6.4, -19.8), (-6.4, 19.8), (-10.2, 19.8))], S.y - .03, LEVEL)
        g = shapely.box(-10.0, -39.2, 47.3, 39.2)
        for W in _walls(M, S, g):
            east = W.n @ S.e < -.9
            for a, b in ((0, W.L / 2 - 19.8), (W.L / 2 + 19.8, W.L)) if east else ((0, W.L),):
                W.box(a, b, -7, -.15, -.8, 0, BLANK)
                W.box(a - .1, b + .1, -.15, .25, -.9, .15, TRIM)
        for s in (-1, 1):
            _block(M, S, -24.6, -9.6, *sorted((s * 19.8, s * 22.0)), -7, -3.6, BLANK, .3)


# ------------------------------------------------------------------------------------------------ the obelisk

def _needle(M, S, fine) -> None:
    """A hundred and sixty-nine metres of marble: work stopped at forty-six for twenty years, and the stone that came after is of another quarry."""
    c, y = S.w(8.45, 0), S.y
    foot, head, neck, tip = 8.4, 5.25, 152.4, 169.3
    r = lambda h: foot + (head - foot) * h / neck
    square = lambda h, k=0.0: [(p[0], y + h, p[1]) for p in o.square(c, S.e, (r(h) if h <= neck else head * (tip - h) / (tip - neck)) + k)]
    lean = (foot - head) / neck
    marks = [(-3, "#e4dfd4"), (46.0, "#d3cabb"), (50.2, "#dad2c4"), (neck, None)]
    for (a, hue), (b, _) in zip(marks, marks[1:]):
        with wearing(M, BLANK=(K.STONE, hue, .61)):
            lines = np.linspace(a, b, max(2, round((b - a) / 25) + 1))
            for h0, h1 in zip(lines, lines[1:]):
                A, B = square(h0), square(h1)
                for i in range(4):
                    j = (i + 1) % 4
                    m = (np.array(A[i]) + A[j]) / 2 - (c[0], y + h0, c[1])
                    n = np.array([m[0], 0, m[2]]) / np.hypot(m[0], m[2])
                    quad(M, [A[i], A[j], B[j], B[i]], (n[0], lean, n[2]), BLANK)
    with wearing(M, BLANK=(K.STONE, "#dad2c4", .61)):
        A = square(neck)
        o.tent(M, [(p[0], p[2]) for p in A], y + neck, (c[0], y + tip - .2, c[1]), BLANK)
    with wearing(M, SHEET=(K.METAL, "#c9cccd", 0)):
        o.lathe(M, c, [(.09, y + tip - .45), (.02, y + tip)], 4, SHEET)
    g = shapely.box(.05, -8.4, 16.85, 8.4)
    for W in _walls(M, S, g):
        slope = head / (tip - neck)
        for s in (-1, 1):  # two small windows to look out of on each side, and one red lamp over them
            at = lambda x, h: W.P(8.4 + x, h, -8.4 + head * (tip - h) / (tip - neck) + .03)
            x0, x1 = sorted((s * 1.45, s * 2.35))
            quad(M, [at(x0, 154.0), at(x1, 154.0), at(x1, 154.75), at(x0, 154.75)], (W.face[0], slope, W.face[2]), GLASS)
        if W.n @ S.e < -.9:
            x = W.L / 2
            W.box(x - 1.75, x + 1.75, -.5, 5.2, -.3, .35, TRIM)
            W.box(x - 2.0, x + 2.0, 5.2, 5.7, -.3, .55, TRIM)
            W.flat(shapely.box(x - 1.2, 0, x + 1.2, 4.6), .37, GLASS)


def raise_(M, S, fine: bool) -> None:
    {CAPITOL: _capitol, HOUSE: _white_house, LINCOLN: _lincoln, NEEDLE: _needle}[S.style["name"]](M, S, fine)

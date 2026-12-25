"""Florence: the cathedral of Santa Maria del Fiore with Brunelleschi's dome, Giotto's bell tower and the baptistery, all three in white marble laid out in panels
framed with green and pink. Plans are the map's outlines; heights are read off elevations. Every wall is told as rows of panels about its openings (`_row`)."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..buildings import ACCENT, BLANK, BRICKS, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM
from ..gothic import WHOLE, Wall, _slope, quad, rose, saint, wearing, window
from ..greats import cusped, foils

GREEN, PINK = ACCENT, SHEET  # the two marbles that are let into the white one

ROWS = [
    dict(name="Florence Cathedral", at=(43.77312, 11.25640), front=(43.773157, 11.255605), way=91.6),
    dict(name="Giotto's Campanile", at=(43.77285, 11.25570), front=(43.772847, 11.255786), way=271.4),
    dict(name="Florence Baptistery", at=(43.77315, 11.25504), front=(43.773148, 11.255267), way=269.9),
]

# the cathedral: half breadths, heights, the middle of the dome
AISLE, NAVE, LONG = 21.2, 10.7, 81.0
DECK, EAVE, RIDGE = 32.6, 45.0, 49.2  # the walk round the aisles and tribunes; the nave's wall and roof
CU, CV, DRUM = 107.6, .5, 26.6
LOW, REACH, INNER = 24.0, 18.3, 10.6  # the tribunes: their lower wall's height, half breadths of the lower and the upper octagon
OUT = 30.1  # from the dome's middle to a tribune's
T8 = math.tan(math.pi / 8)
C8 = math.cos(math.pi / 8)


def wear(which: str) -> dict:
    white = {"Florence Baptistery": "#e6e2d9", "Giotto's Campanile": "#e6ddd2"}.get(which, "#e4ddd3")
    # (the page takes a dark K.MARBLE for red sandstone: only the white one may be that)
    return {BLANK: (K.MARBLE, white, .9), TRIM: (K.STONE, "#e6dfd4", WHOLE), GREEN: (K.STONE, "#43574d", WHOLE), PINK: (K.STONE, "#cda595" if which[0] == "G" else "#c89a8b", WHOLE), PITCHED: (K.TILE,
            "#9f5539", .24), LEVEL: (K.CONCRETE, "#a59d90", 0),
            GLASS: (K.PANE, "#14191e", 0), TIMBER: (K.METAL, "#45453b", 0), IRON: (K.METAL, "#26282a", 0), GILT: (K.GOLD, "#d9a93c", 0), BRICKS: (K.RUBBLE, "#8f7b63", .35)}


def ground(which: str) -> list:
    if which == "Giotto's Campanile":
        return [(0, -7.2), (14.5, -7.2), (14.5, 7.2), (0, 7.2)]
    if which == "Florence Baptistery":
        return [(0, -7), (9.9, -16.9), (23.9, -16.9), (33.8, -7), (37.6, -6.6), (37.6, 6.6), (33.8, 7), (23.9, 16.9), (9.9, 16.9), (0, 7)]
    half = [(0, 22.1), (80.3, 22.1), (81.6, 24.7), (85.3, 27.5), (89.3, 27.5), (89.3, 38.1), (100.2, 48.9), (115.4, 48.9), (125.9, 38.1), (125.9, 27.5), (129.6, 27.5), (134, 23.5), (134, 18.6), (145, 18.6), (155.9, 7.6)]
    return half + [(u, -v) for u, v in half[::-1]]


# ------------------------------------------------------------------------------------------------ marble in panels

def _lay(W: Wall, x0, x1, y0, y1, z, kind) -> None:
    if x1 - x0 > .02 and y1 - y0 > .02:
        quad(W.M, [W.P(x0, y0, z), W.P(x1, y0, z), W.P(x1, y1, z), W.P(x0, y1, z)], W.face, kind)


def _loz(W: Wall, x, y, a, b, z, kind) -> None:
    quad(W.M, [W.P(x - a, y, z), W.P(x, y - b, z), W.P(x + a, y, z), W.P(x, y + b, z)], W.face, kind)


def _panel(W: Wall, x0, x1, y0, y1, look="w", z=0.0) -> None:
    """One slab in its frame of green. w: white; l: with a thin line in it; p: a pink heart; d: a lozenge; g: green all over; h: a round head; b: a pair of dark lights under pointed heads."""
    w, h = x1 - x0, y1 - y0
    if w < .16 or h < .16:
        return
    if look == "b":
        return _pair(W, (x0 + x1) / 2, w, y0, y1, z)
    fine, g = W.M.fine, min(.24, w * .15, h * .15)
    _lay(W, x0, x1, y0, y1, z + .025, GREEN)
    if look == "g":
        return
    if look == "h":
        r = w / 2 - g
        W.flat(shapely.union_all([shapely.box(x0 + g, y0 + g, x1 - g, y1 - g - r), shapely.Point((x0 + x1) / 2, y1 - g - r).buffer(r, quad_segs=4 if fine else 2)]), z + .05, BLANK)
        return
    _lay(W, x0 + g, x1 - g, y0 + g, y1 - g, z + .05, BLANK)
    if not fine or w < .7 or h < .7:
        return
    k = g * 2.1
    if look == "p":
        _lay(W, x0 + k, x1 - k, y0 + k, y1 - k, z + .075, PINK)
    elif look == "l":
        _lay(W, x0 + k, x1 - k, y0 + k, y1 - k, z + .075, GREEN)
        _lay(W, x0 + k + .07, x1 - k - .07, y0 + k + .07, y1 - k - .07, z + .1, BLANK)
    elif look == "d":
        b = min(h * .32, w * .55)
        _loz(W, (x0 + x1) / 2, (y0 + y1) / 2, w * .28, b, z + .075, GREEN)
        _loz(W, (x0 + x1) / 2, (y0 + y1) / 2, w * .18, b * .66, z + .1, PINK)


def _tip(x, w, y0, y1, rise=.8):
    """A pointed opening whose head is `rise` of its breadth high."""
    h, e = w / 2, w * rise
    r = (h * h + e * e) / (2 * h)
    a = np.linspace(0, math.asin(min(e / r, 1)), 6)
    right = [(x + h - r + r * math.cos(t), y1 - e + r * math.sin(t)) for t in a]
    return shapely.make_valid(shapely.Polygon([(x - h, y0), (x + h, y0), *right, *[(2 * x - q, y) for q, y in right[-2::-1]]]))


def _pair(W: Wall, x, w, y0, y1, z=0.0) -> None:
    """Two dark lights side by side in a white frame, that let nothing in: they cover every pier of the front."""
    _lay(W, x - w / 2, x + w / 2, y0, y1, z + .025, GREEN)
    _lay(W, x - w / 2 + .16, x + w / 2 - .16, y0 + .16, y1 - .16, z + .05, BLANK)
    a = (w - .32) / 2
    if w > 2.4 and W.M.fine:  # a broad one: strips of pink beside it, a shaft before each jamb, a round leaf over the two
        for s in (-1, 1):
            _lay(W, *sorted((x + s * (w / 2 - .26), x + s * (w / 2 - .56))), y0 + .3, y1 - .3, z + .075, PINK)
        a = (w - 1.5) / 2
        for s in (-1, 0, 1):
            o.lathe(W.M, W.P(x + s * a, 0, z + .1)[::2], [(.13, W.S.y + y0 + .3), (.08, W.S.y + y0 + .45), (.08, W.S.y + y1 - 1.0 - a * .5), (.14, W.S.y + y1 - .85 - a * .5), (.14, W.S.y + y1 - .75 - a * .5)], 5, TRIM)
    for s in (-1, 1):
        if W.M.fine:
            W.flat(_tip(x + s * a / 2, a * .66, y0 + .5, y1 - .4), z + .075, GREEN)
        else:
            _lay(W, x + s * a / 2 - a * .3, x + s * a / 2 + a * .3, y0 + .5, y1 - .7, z + .075, GREEN)


def _free(x0, x1, y0, y1, taken, least=.4) -> list:
    """What a row from y0 to y1 has left between the openings: `taken` are boxes (x0, x1, y0, y1)."""
    run, at = [], x0
    for a, b, *_ in sorted(q for q in taken if q[2] < y1 - .05 and q[3] > y0 + .05 and q[1] > x0 and q[0] < x1):
        if a - at > least:
            run.append((at, a))
        at = max(at, b)
    return run + ([(at, x1)] if x1 - at > least else [])


def _row(W: Wall, x0, x1, y0, y1, taken=(), step=1.6, look="w", z=0.0, gap=.14) -> None:
    """Slabs side by side on what is free of the wall; `look` goes round, a letter each. A row an opening ends in goes on over it."""
    cuts = sorted({y0, y1, *(y for q in taken if q[0] < x1 and q[1] > x0 for y in q[2:4] if len(q) < 5 and y0 + .9 < y < y1 - .9)})
    for lo, hi in zip(cuts, cuts[1:]):
        for a, b in _free(x0, x1, lo, hi, taken):
            n = max(1, round((b - a) / step))
            s = (b - a) / n
            for i in range(n):
                _panel(W, a + s * i + gap / 2, a + s * (i + 1) - gap / 2, lo + gap / 2, hi - gap / 2, look[min(i, n - 1 - i) % len(look)], z)


def _under(x, half, foot, peak, gap=.35) -> list:
    """What a gable takes of a wall, in steps. (A fifth number says that no new row begins where it ends.)"""
    ys = np.linspace(foot, peak, 9)
    return [(x - half * (peak - a) / (peak - foot) - gap, x + half * (peak - a) / (peak - foot) + gap, a, b, 1) for a, b in zip(ys, ys[1:])]


def _band(W: Wall, x0, x1, y0, y1, taken=(), kind=GREEN, z=0.0, dots=False) -> None:
    """A course of coloured marble; `dots`: white lozenges in it."""
    for a, b in _free(x0, x1, y0, y1, taken, .1):
        _lay(W, a, b, y0, y1, z + .028, kind)
        if dots and W.M.fine and b - a > .5:
            n = max(1, round((b - a) / ((y1 - y0) * 1.5)))
            s = (b - a) / n
            for i in range(n):
                _loz(W, a + s * (i + .5), (y0 + y1) / 2, s * .44, (y1 - y0) * .40, z + .055, BLANK)


def _ledges(W: Wall, x0, x1, ys, taken=(), high=.45, proud=.35, z=0.0) -> None:
    for y in ys:
        for a, b in _free(x0, x1, y - high, y, taken, .1):
            W.ledge(y, high, proud, a, b, z)


def _gallery(W: Wall, y, x0=0.0, x1=None, z=0.0, out=1.0, step=1.35, e0=0.0, e1=0.0, rake=0.0, parapet=1.25) -> None:
    """The walk that runs round everything: consoles, small arches from one to the next, a floor, and a parapet cut through with stars. y is the foot of the consoles, 3.2 m under its top.
    `e0`, `e1`: how far it goes on past the ends as it turns a corner, a metre out; `rake`: metres it climbs from x0 to x1."""
    x1 = W.L if x1 is None else x1
    M, fine = W.M, W.M.fine
    n = max(1, round((x1 - x0) / (step if fine else step * 2.2)))
    s, lift = (x1 - x0) / n, lambda x: rake * (x - x0) / (x1 - x0)
    for i in range(n + 1):
        x = min(max(x0 + s * i, x0 + .16), x1 - .16)
        for a, b, d in ((0, .55, .38), (.5, 1.05, .72), (1.0, 1.45, .98)) if fine else ((0, 1.4, .8),):
            W.box(x - .16, x + .16, y + a + lift(x), y + b + lift(x), z, z + out * d, TRIM)
    P = lambda x, h, k: W.P(x, y + h + lift(min(max(x, x0), x1)), z + out * k)
    A, B = x0 - e0 * out, x1 + e1 * out
    if fine:  # the arches, each a plate between two consoles, and a dark lozenge in the wall under it
        for i in range(n):
            a, b = x0 + s * i, x0 + s * (i + 1)
            m, k = (a + b) / 2, lift((a + b) / 2)
            W.plate(shapely.box(a, y + 1.05 + k, b, y + 1.75 + k).difference(shapely.Point(m, y + 1.05 + k).buffer(s * .36, quad_segs=3)), z + out * .97, z + out * .75, TRIM)
            _lay(W, a + .3, b - .3, y + .25 + k, y + 1.0 + k, z + .03, GREEN)
            _loz(W, m, y + .62 + k, .24, .26, z + .055, BLANK)
    else:
        quad(M, [P(A, 1.2, .9), P(B, 1.2, .9), P(B, 1.75, .9), P(A, 1.75, .9)], W.face, TRIM)
    top = 1.95 + parapet
    for a, b, k, kind in ((1.75, 1.95, 1.15, TRIM), (top - .14, top, 1.13, TRIM)):  # its floor's edge, and the rail
        back = .98 - .22 / out if a > 2 else 0
        quad(M, [P(A, a, k), P(B, a, k), P(B, b, k), P(A, b, k)], W.face, kind)
        quad(M, [P(A, b, k), P(B, b, k), P(B, b, back), P(A, b, back)], (0, 1, 0), kind)
        quad(M, [P(A, a, k), P(B, a, k), P(B, a, 0 if a < 2 else back), P(A, a, 0 if a < 2 else back)], (0, -1, 0), kind)
    if fine and parapet > .8:
        m = max(1, round((B - A) / 1.15))
        q = (B - A) / m
        for i in range(m):
            a = A + q * i
            k = lift(min(max(a + q / 2, x0), x1))
            g = shapely.Polygon([(a, y + 1.95 + k - rake / (x1 - x0) * q / 2), (a + q, y + 1.95 + k + rake / (x1 - x0) * q / 2), (a + q, y + top - .14 + k + rake / (x1 - x0) * q / 2), (a, y + top - .14 + k - rake / (x1 - x0) * q / 2)])
            g = g.difference(foils(a + q / 2, y + 1.95 + (parapet - .14) / 2 + k, min(q, parapet) * .36, 6, 0, 1))
            W.plate(g, z + out * 1.04, z + out * 1.04 - .16, TRIM)
            back = W.n * -1
            for t in _tris(g):
                quad(M, [W.P(u, v, z + out * 1.04 - .16) for u, v in t], (back[0], 0, back[1]), TRIM)
    else:
        for k, f in ((1.04, 1), (.9, -1)):
            quad(M, [P(A, 1.95, k), P(B, 1.95, k), P(B, top - .14, k), P(A, top - .14, k)], (W.face[0] * f, 0, W.face[2] * f), TRIM)


def _tris(g):
    from ..buildings import triangles
    for q in shapely.get_parts(g):
        if q.geom_type == "Polygon" and q.area > 1e-3:
            yield from triangles(shapely.geometry.polygon.orient(q, 1.0))


def _tall(W: Wall, x, w, y0, y1, peak, many=2, deep=.9) -> list:
    """A tall window of two lights under a gable, a twisted shaft at each side with a spike on it. Gives what it takes of the wall."""
    fine = W.M.fine
    window(W, x, w, y0, y1, many, deep, hood=fine)
    half = w * .5 + .75
    foot = y1 - w * .75
    for s in (-1, 1):
        W.box(x + s * (w / 2 + .5) - .24, x + s * (w / 2 + .5) + .24, y0 - .5, foot, 0, .34, TRIM)
        if fine:
            c = W.P(x + s * (w / 2 + .5), 0, .4)[::2]
            o.lathe(W.M, c, [(.3, W.S.y + foot), (.3, W.S.y + foot + .3), (.16, W.S.y + foot + .5), (.2, W.S.y + foot + 1.6), (0, W.S.y + foot + 3.2)], 5, TRIM)
            _lay(W, x + s * (w / 2 + .5) - .1, x + s * (w / 2 + .5) + .1, y0, foot - .4, .37, PINK)
    W.box(x - half, x + half, y0 - .9, y0 - .45, 0, .45, TRIM, top=.15)
    g = shapely.Polygon([(x - half, foot), (x + half, foot), (x, peak)])
    W.plate(g.difference(_tip(x, w + .1, y0, y1 + .05, .95)), .3, 0, TRIM)
    if fine:
        in_ = shapely.Polygon([(x - half * .52, y1 + .1 + (peak - y1) * .10), (x + half * .52, y1 + .1 + (peak - y1) * .10), (x, peak - (peak - foot) * .17)]).difference(_tip(x, w + .6, y0, y1 + .4, .95))
        W.flat(in_, .33, GREEN)
        W.flat(foils(x, y1 + (peak - y1) * .42, w * .17, 6, 0, 2), .36, BLANK)
    _slopes(W, x, half, foot, peak, .3, .5)
    return [(x - half - .1, x + half + .1, y0 - 1, foot, 1)] + _under(x, half, foot, peak + .4)


def _slopes(W: Wall, x, half, foot, peak, z0, z1, t=.26, leaves=6) -> None:
    """The two raking edges of a gable, with leaves on them and a flower at the top."""
    from ..gothic import flower, leaf
    g = shapely.Polygon([(x - half, foot), (x + half, foot), (x, peak)])
    W.plate(shapely.Polygon([(x - half - .2, foot), (x - half + t * 1.6, foot), (x, peak - t * 3), (x + half - t * 1.6, foot), (x + half + .2, foot), (x, peak + .3)]), z1, z0 - .15, TRIM)
    if W.M.fine:
        for s in (-1, 1):
            for k in np.linspace(.08, .9, leaves):
                leaf(W.M, W.P(x + s * half * (1 - k), 0, z1 - .12)[::2], W.S.y + foot + (peak - foot) * k + .2, .42, W.d * s, .4)
        flower(W.M, W.P(x, 0, z1 - .15)[::2], W.S.y + peak, 1.1 + half * .12)


# ------------------------------------------------------------------------------------------------ doors

MOSAIC = [("#2c3f5c", 0.0), ("#a8874a", .30), ("#7c443c", -.34), ("#566c80", .62), ("#8e6248", -.66)]


def _portal(W: Wall, x, w, door, h, top, peak, z=1.1, deep=1.3, fine=True, spikes=True) -> list:
    """A door in rings of marble that step back from z to -deep, a mosaic over its lintel, a gable that starts where the arch does, and a turret at each side.
    The wall must be open for _tip(x, w, 0, top, .62). `door`, `h`: breadth and height of the leaves."""
    M, S = W.M, W.S
    rings = 6 if fine else 3
    sill = h + .9  # under the mosaic
    narrow, low = door + 1.0, top - (w - door - 1.0) * .62
    G = [_tip(x, w + (narrow - w) * i / rings, 0, top + (low - top) * i / rings, .62) for i in range(rings + 1)]
    for i in range(rings):
        a, b = z - (z + deep) * i / rings, z - (z + deep) * (i + 1) / rings
        W.plate(G[i].difference(G[i + 1]), a, b, (TRIM, GREEN, TRIM, PINK, TRIM, TRIM)[i] if fine else TRIM)
        if fine:
            for s in (-1, 1):  # a shaft in every step
                q = x + s * (w / 2 - (w - narrow) / 2 * (i + 1) / rings)
                foot = top - w * .62 + (low - top) * i / rings * .4
                c = W.P(q, 0, a - .02)[::2]
                o.lathe(M, c, [(.17, S.y), (.17, S.y + 1.2), (.11, S.y + 1.35), (.11, S.y + foot - .5), (.19, S.y + foot), (.19, S.y + foot + .15)], 7, TRIM)
    mos = G[-1].intersection(shapely.box(x - w, sill, x + w, top))
    with wearing(M, BLANK=(K.PLASTER, MOSAIC[0][0], 0)):
        W.flat(mos, -deep - .02, BLANK)
    if fine:
        hi = mos.bounds[3] - sill
        with wearing(M, BLANK=(K.GOLD, "#b08a3a", 0)):
            W.flat(mos.difference(mos.buffer(-.16)), -deep + .03, BLANK)
        for colour, at in MOSAIC[1:] + [("#b9ab8f", 0.0)]:
            tall = hi * (.72 if at == 0 else .58 if abs(at) < .5 else .44)
            c = x + at * narrow * .62
            with wearing(M, TRIM=(K.PLASTER, colour, 0)):  # as good as flat, but with folds and a head
                o.carved(M, f"t{int(abs(at) * 9) % 6}", W.P(c, 0, -deep + .04)[::2], S.y + sill + .2 + (.25 if at == 0 else 0), tuple(W.n), (tall, tall, tall * .3))
    if fine and spikes:  # two saints on brackets before the jambs
        for s in (-1, 1):
            c = W.P(x + s * (narrow / 2 + .75), 0, -.05)[::2]
            o.lathe(M, c, [(.1, S.y + 2.3), (.4, S.y + 2.9), (.4, S.y + 3.05)], 6, TRIM)
            saint(M, c, S.y + 3.05, 2.3, W.n - W.d * s, 2 + s, "f")
            o.lathe(M, c, [(.42, S.y + 5.7), (.42, S.y + 6.0), (.2, S.y + 6.3), (0, S.y + 7.5)], 6, TRIM)
    W.box(x - narrow / 2, x + narrow / 2, h, sill, -deep - .3, -deep + .12, TRIM)
    for s in (-1, 1):
        W.box(x + s * (door / 2 + .25) - .25, x + s * (door / 2 + .25) + .25, 0, h, -deep - .3, -deep + .05, TRIM)
    W.flat(shapely.box(x - door / 2, 0, x + door / 2, h), -deep - .3, TIMBER)
    if fine:  # leaves of bronze in panels
        for s in (-1, 1):
            for a, b in ((.04, .20), (.23, .40), (.43, .78), (.81, .97)):
                W.box(x + s * door * .25 - door * .19, x + s * door * .25 + door * .19, h * a, h * b, -deep - .3, -deep - .22, TIMBER)
                with wearing(M, TIMBER=(K.METAL, "#6b6753", 0)):
                    W.box(x + s * door * .25 - door * .14, x + s * door * .25 + door * .14, h * (a + .02), h * (b - .02), -deep - .22, -deep - .18, TIMBER)
                    for k in range(3 if b - a > .3 else 0):
                        W.box(x + s * door * .25 + door * (.08 * k - .11), x + s * door * .25 + door * (.08 * k - .05), h * (a + .06), h * (b - .10 + .03 * (k == 1)), -deep - .18, -deep - .1, TIMBER)
    # the block the door is cut in, up to where its gable starts, and the gable
    spring, half = top - w * .62, w / 2 + (1.0 if spikes else .6)
    g = shapely.union_all([shapely.box(x - half, 0, x + half, spring), shapely.Polygon([(x - half, spring), (x + half, spring), (x, peak)])]).difference(G[0])
    W.plate(g, z, 0, TRIM)
    for s in (-1, 1):
        for a, b, look in ((.4, 1.5, "g"), (1.7, spring * .5, "p"), (spring * .5 + .15, spring - .2, "p")):
            _panel(W, *sorted((x + s * (w / 2 + .14), x + s * (half - .14))), a, b, look, z)
    if fine:
        W.flat(G[0].buffer(.55, join_style="mitre").difference(G[0].buffer(.22, join_style="mitre")).intersection(shapely.box(x - half, spring, x + half, top + 1)).intersection(g), z + .03, GREEN)
        in_ = shapely.Polygon([(x - half * .74, spring + 1.0), (x + half * .74, spring + 1.0), (x, peak - (peak - spring) * .13)]).difference(G[0].buffer(.8,
                join_style="mitre")).intersection(shapely.box(x - half, top - w * .2, x + half, peak))
        W.flat(in_, z + .03, GREEN)
        W.flat(in_.buffer(-.32, join_style="mitre"), z + .06, BLANK)
        W.flat(in_.buffer(-.55, join_style="mitre"), z + .09, PINK if spikes else GREEN)
        W.flat(in_.buffer(-.75, join_style="mitre"), z + .12, BLANK)
        for s in (-1, 1) if spikes else ():  # a crowd kneels before her
            for i in range(3):
                saint(M, W.P(x + s * (1.3 + .75 * i), 0, z + .1)[::2], S.y + top + 1.05 - .28 * i, 1.75 - .25 * i, W.n - W.d * s, i + 2, "t")
        W.plate(shapely.Point(x, top + (peak - top) * .36).buffer(w * .13, quad_segs=5).difference(shapely.Point(x, top + (peak - top) * .36).buffer(w * .095, quad_segs=5)), z + .16, z, TRIM)
        with wearing(M, BLANK=(K.GOLD, "#b9943f", 0)):
            W.flat(shapely.Point(x, top + (peak - top) * .36).buffer(w * .095, quad_segs=5), z + .08, BLANK)
        saint(M, W.P(x, 0, z + .08)[::2], S.y + top + (peak - top) * .36 - w * .09, w * .17, W.n, 3, "t")
    _slopes(W, x, half, spring, peak, z, z + .3, .3 + w * .02, 9)
    if spikes:
        for s in (-1, 1):
            c = x + s * (half + .25)
            W.box(c - .5, c + .5, 0, spring + 2.2, 0, z + .5, TRIM)
            for a in np.arange(1.6, spring + 1, (spring + .6) / 5):
                _panel(W, c - .4, c + .4, a, a + (spring + .6) / 5 - .2, "p", z + .5)
            p = np.array(W.P(c, 0, z * .5 + .1)[::2])
            for k in range(2 if fine else 1):  # an open turret with somebody in it
                y = spring + 2.2 + k * 2.6
                if fine:
                    if not k:
                        saint(M, p, S.y + y, 1.7, W.n, int(c), "t")
                    for i, j in ((-1, -1), (-1, 1), (1, 1), (1, -1)):
                        q = p + W.d * i * .36 + W.n * j * .36
                        o.lathe(M, q, [(.09, S.y + y), (.09, S.y + y + 2.2)], 5, TRIM)
                else:
                    M.box(p, W.d, (.4, .4), S.y + y, S.y + y + 2.2, TRIM)
                M.box(p, W.d, (.52, .52), S.y + y + 2.2, S.y + y + 2.6, TRIM, under=True)
                if k or not fine:
                    o.tent(M, o.square(p, W.d, .5), S.y + y + 2.6, (p[0], S.y + y + 5.4, p[1]), TRIM)
                    break
                M.box(p, W.d, (.3, .3), S.y + y + 2.6, S.y + y + 4.8, TRIM)
    e = .9 if spikes else .2
    return [(x - half - e, x + half + e, 0, spring + (2.3 if spikes else 0), 1)] + ([(x + s * (half + .25) - .65, x + s * (half + .25) + .65, spring, spring + 11, 1) for s in (-1,
            1)] if spikes else []) + _under(x, half, spring, peak + .5, .3)


def _niches(W: Wall, x0, x1, y, n, tall=2.7, king=False, z=0.0) -> list:
    """A row of saints under gables, on twisted shafts, in hollows of the wall. Gives the openings the wall needs."""
    s, M, S = (x1 - x0) / n, W.M, W.S
    holes = []
    for i in range(n):
        mid = king and i == n // 2
        x, up = x0 + s * (i + .5), .8 if mid else 0
        g = _tip(x, s * .62, y, y + tall + .95 + up, .7)
        holes.append(g)
        with wearing(M, BLANK=(K.PLASTER, "#5a3b3c" if not mid else "#2c3a5c", 0)):
            W.flat(g, -.85, BLANK)
        if not mid:  # green between the gables
            _lay(W, x - s / 2, x + s / 2, y + tall + 1.0, y + tall + 2.0, z + .025, GREEN)
        if M.fine:
            saint(M, W.P(x, 0, -.30)[::2], S.y + y + .1, tall * (1.12 if mid else .95), W.n, i * 5 + n, "f")
            k = tall + .3 + up
            for e in (-1, 1):
                c = W.P(x + e * s * .40, 0, .16)[::2]
                o.lathe(M, c, [(.15, S.y + y - .3), (.15, S.y + y), (.09, S.y + y + .15), (.09, S.y + y + k * .74), (.16, S.y + y + k * .80), (.16, S.y + y + k * .86)], 6, TRIM)
            W.plate(shapely.Polygon([(x - s * .5, y + k * .80), (x + s * .5, y + k * .80), (x, y + tall + 2.1 + up)]).difference(_tip(x, s * .64, y, y + tall + .97 + up, .7)), .26, 0, TRIM)
            W.flat(foils(x, y + tall + 1.35 + up, .15, 4, 0, 1), .29, PINK)
    return holes


# ------------------------------------------------------------------------------------------------ the cathedral

ROWS_LOW = [(1.6, 5.4, "l"), (6.2, 11.2, "wp"), (11.8, 17.2, "l"), (17.8, 23.0, "wp"), (23.6, 28.2, "l")]


def _foot(W: Wall, x0, x1, taken=(), z=0.0, high=1.4, green=True) -> None:
    """The plinth: steps of white marble with green courses between."""
    for a, b in _free(x0, x1, 0, high, taken, .1):
        W.box(a, b, W.S.low, .45, z, z + .5, TRIM, top=.05)
        W.box(a, b, .45, high, z, z + .28, TRIM, top=.12)
        if green:
            _lay(W, a, b, .6, high - .28, z + .31, GREEN)


def _pier(W: Wall, x0, x1, y1, reach, looks, x=None) -> None:
    """A flat pier up a wall: `looks` are its rows (y0, y1, look). Its flanks have a frame each."""
    W.box(x0, x1, W.S.low, y1, 0, reach, BLANK)
    _foot(W, x0, x1, z=reach)
    for a, b, look in looks:
        _panel(W, x0 + .22, x1 - .22, a, b, look, reach)
        for x, m in ((x0, -1), (x1, 1)):
            if reach > .7:
                p = lambda k, y, e: tuple(np.array(W.P(x, y, k)) + np.array([W.d[0], 0, W.d[1]]) * m * e)
                for i, e, kind in ((.14, .025, GREEN), (.3, .05, BLANK)):
                    quad(W.M, [p(i, a + i, e), p(reach - i, a + i, e), p(reach - i, b - i, e), p(i, b - i, e)], (W.d[0] * m, 0, W.d[1] * m), kind)


def _sides(M, S, fine) -> None:
    """The aisles' walls under their gallery, the lean-to roofs, and the nave's wall with a round window to each bay."""
    a, b = 3.4, LONG - .4
    for s in (1, -1):
        W = Wall(M, S, *(((a, AISLE), (b, AISLE)) if s > 0 else ((b, -AISLE), (a, -AISLE))))
        X = (lambda u: u - a) if s > 0 else (lambda u: b - u)
        tall = [(X(53.1), 2.9, 7.6, 23.4, 28.3), (X(71.4), 2.9, 7.6, 23.4, 28.3), *((X(u), 1.7, 8.4, 20.2, 24.0) for u in (9.6, 17.0, 24.2, 37.4))]
        doors = [(X(30.8), 4.9, 2.7, 5.6, 11.0, 18.5), (X(77.0), 3.6, 2.0, 4.6, 8.6, 13.5)]
        holes = [shapely.box(x - w / 2, y0, x + w / 2, y1 - w * .95).union(_tip(x, w, y0, y1, .95)) for x, w, y0, y1, _ in tall] + [_tip(x, w, 0, top, .62) for x, w, _, _, top, _ in doors]
        W.plate(shapely.box(0, S.low, W.L, DECK - 1.5).difference(shapely.union_all(holes)), 0, -.9, BLANK)
        taken = [t for q in tall for t in _tall(W, *q)] + [t for x, w, d, h, top, peak in doors for t in _portal(W, x, w, d, h, top, peak, .75, .9, fine, False)]
        piers = [X(44.2), X(62.2), X(LONG - 1.4)]
        for x in piers:
            x0, x1 = max(x - 1.15, 0), min(x + 1.15, W.L)
            taken.append((x0, x1, -1, 40))
            _pier(W, x0, x1, DECK - 1.5, .85, [(2, 5.3, "b"), (6.4, 11.0, "w"), (12, 15.2, "b"), (15.6, 17.0, "p"), (18, 22.8, "b"), (23.8, 28.1, "b"), (28.7, 30.9, "p")])
        for y0, y1, look in ROWS_LOW:
            _row(W, 0, W.L, y0, y1, taken, 1.75, look)
        _row(W, 0, W.L, 28.9, DECK - 1.75, taken, .85, "wg")
        for y in (5.8, 11.5, 17.5, 23.3, 28.6):
            _ledges(W, 0, W.L, [y], taken, .32, .24)
            _band(W, 0, W.L, y - .62, y - .36, taken, PINK if y in (11.5, 23.3) else GREEN)
        _foot(W, 0, W.L, taken)
        _gallery(W, DECK - 1.6, z=.85, out=.9)
        W.box(0, W.L, DECK - 2.1, DECK - 1.6, 0, .85, TRIM)
        W.box(0, W.L, DECK - 1.6, DECK + .3, -.5, .85, BLANK)
        _slope(M, S, [((a, s * (AISLE - .4)), DECK + .32), ((b, s * (AISLE - .4)), DECK + .32), ((b, s * NAVE), 36.8), ((a, s * NAVE), 36.8)])
        # the nave
        V = Wall(M, S, *(((a, NAVE), (LONG + .3, NAVE)) if s > 0 else ((LONG + .3, -NAVE), (a, -NAVE))))
        X = (lambda u: u - a) if s > 0 else (lambda u: LONG + .3 - u)
        eyes = [(X(u), 40.9) for u in (17.0, 35.1, 53.1, 71.4)]
        V.plate(shapely.box(0, DECK + 1, V.L, EAVE).difference(shapely.union_all([shapely.Point(p).buffer(2.3, quad_segs=6 if fine else 3) for p in eyes])), 0, -.6, BLANK)
        taken = [_eye(V, *p, 1.65, 2.55) for p in eyes]
        for u in (26, 44.2, 62.2, LONG - .6):
            x0, x1 = max(X(u) - .75, 0), min(X(u) + .75, V.L)
            V.box(x0, x1, 36.8, EAVE - .8, 0, .32, BLANK)
            for y0, y1 in ((37.3, 40.7), (40.9, 44.0)):
                _panel(V, x0 + .15, x1 - .15, y0, y1, "g", .32)
            taken.append((x0, x1, 0, 99))
        for y0, y1 in ((37.3, 40.7), (40.9, 44.0)):
            _row(V, 0, V.L, y0, y1, taken, 1.9, "l")
        V.ledge(37.15, .3, .3)
        _band(V, 0, V.L, EAVE - .95, EAVE - .55, (), GREEN, dots=True)
        V.ledge(EAVE + .1, .6, .75)
        _slope(M, S, [((a - .4, s * (NAVE + .85)), EAVE - .1), ((LONG + 1, s * (NAVE + .85)), EAVE - .1), ((LONG + 1, 0), RIDGE), ((a - .4, 0), RIDGE)])


def _eye(W: Wall, x, y, r, R, deep=.6, bars=False) -> tuple:
    """A round window: glass far back in a funnel of marble, a ring about it. The wall is open to nine tenths of R."""
    M = W.M
    n = 28 if M.fine else 12
    W.flat(shapely.Point(x, y).buffer(r * 1.02, quad_segs=n // 4), -deep - .5, GLASS)
    t = np.arange(n + 1) * 2 * math.pi / n
    rings = [(r, -deep - .5, TRIM), (r * 1.12, -deep * .8, PINK if M.fine else TRIM), (R * .82, -.12, TRIM), (R * .82, .16, TRIM), (R * .92, .26, TRIM), (R, .26, TRIM), (R, 0, TRIM)]
    for (r0, z0, kind), (r1, z1, _) in zip(rings, rings[1:]):
        for a, b in zip(t, t[1:]):
            m = (a + b) / 2
            up = -(z1 - z0), r1 - r0  # how much it looks along the radius, and out of the wall
            n_ = tuple(W.n[i // 2] * up[1] + W.d[i // 2] * math.cos(m) * up[0] if i != 1 else math.sin(m) * up[0] for i in range(3))
            quad(M, [W.P(x + q * math.cos(k), y + q * math.sin(k), z) for q, k, z in ((r0, a, z0), (r0, b, z0), (r1, b, z1), (r1, a, z1))], n_, kind)
    if M.fine:
        for k in range(4) if bars else ():
            k = k * math.pi / 4
            quad(M, [W.P(x + i * math.cos(k) * r - j * math.sin(k) * .05, y + i * math.sin(k) * r + j * math.cos(k) * .05, -deep - .4) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], W.face, IRON)
        W.flat(shapely.Point(x, y).buffer(R + .3, quad_segs=7).difference(shapely.Point(x, y).buffer(R - .02, quad_segs=7)), .04, GREEN)
    return x - R - .3, x + R + .3, y - R - .3, y + R + .3


def _front(M, S, fine) -> None:
    """The front of 1887: four piers, three doors under gables, a rose over each, saints in a row, and the gallery that steps up over the nave with a low gable on it."""
    B = 22.1
    W = Wall(M, S, (1.2, -B), (1.2, B))
    X = lambda v: v + B
    base, high, peak = DECK - 1.6, 47.9, 50.6  # the foot of the galleries, at the sides, over the piers, and at the top of the gable
    holes = [_tip(X(0), 8.2, 0, 16.2, .62)] + [_tip(X(v), 5.6, 0, 11.6, .62) for v in (-14.8, 14.8)]
    holes += [shapely.Point(X(0), 35.4).buffer(3.6, quad_segs=10)] + [shapely.Point(X(v), 20.4).buffer(2.3, quad_segs=8) for v in (-14.8, 14.8)]
    holes += _niches(W, X(-7.2), X(7.2), 25.4, 9, 2.5, True) + _niches(W, X(-18.5), X(-11.2), 25.4, 4, 2.5) + _niches(W, X(11.2), X(18.5), 25.4, 4, 2.5)
    wall = shapely.union_all([shapely.box(0, S.low, 2 * B, base + 1.9), shapely.box(X(-11.1), 0, X(11.1), high), shapely.Polygon([(X(-7.6), high - .01), (X(7.6), high - .01), (X(0), peak + 1.8)])])
    W.plate(wall.difference(shapely.union_all(holes)), 0, -1.3, BLANK)
    taken = _portal(W, X(0), 8.2, 3.5, 7.9, 16.2, 23.9, 1.3, 1.3, fine) + [t for v in (-14.8, 14.8) for t in _portal(W, X(v), 5.6, 2.9, 6.4, 11.6, 17.4, 1.1, 1.3, fine, False)]
    # its three wheels
    _wheel(W, X(0), 35.4, 2.6, 4.5, fine)
    for v in (-14.8, 14.8):
        _wheel(W, X(v), 20.4, 1.7, 2.75, fine)
        taken.append((X(v) - 3.05, X(v) + 3.05, 17.3, 23.4))
        _square(W, X(v), 20.4, 3.0)
    _square(W, X(0), 35.4, 5.2)
    taken += [(X(0) - 5.2, X(0) + 5.2, 30.2, 40.6)]
    # the piers
    pier = [(2.4, 6.6, "b"), (17.4, 20.4, "b"), (21.0, 24.0, "b"), (26.0, 30.3, "b")]
    for v0, v1, tall in ((-22.1, -18.6, False), (18.6, 22.1, False), (-11.1, -7.4, True), (7.4, 11.1, True)):
        x0, x1 = X(v0), X(v1)
        rows = pier + ([(35.6, 39.0, "b"), (39.8, 43.0, "b")] if tall else [])
        _pier(W, x0, x1, high if tall else base, 1.2, rows)
        taken.append((x0, x1, -1, 60))
        for y0, y1, kind in ((1.7, 2.1, GREEN), (7.0, 7.3, PINK), (24.6, 25.0, GREEN), (16.5, 16.9, GREEN)):
            _band(W, x0, x1, y0, y1, (), kind, 1.2)
        for y in (7.8, 17.1, 20.9, 24.5, 25.6) + ((39.4, 43.6) if tall else ()):
            W.box(x0 - .16, x1 + .16, y - .35, y, 0, 1.45, TRIM, top=.12)
        # somebody in a tabernacle at the height of the doors' arches
        m = (x0 + x1) / 2
        _panel(W, x0 + .2, x1 - .2, 8.1, 16.3, "p", 1.2)
        with wearing(M, BLANK=(K.PLASTER, "#4d3b40", 0)):
            W.flat(_tip(m, 1.5, 9.8, 13.7, .7), 1.32, BLANK)
        W.box(m - 1.0, m + 1.0, 9.2, 9.8, 1.2, 1.95, TRIM)
        W.box(m - .7, m + .7, 8.7, 9.2, 1.2, 1.6, TRIM)
        if fine:
            saint(M, W.P(m, 0, 1.66)[::2], S.y + 9.8, 2.7, W.n, int(m), "f")
            for e in (-1, 1):
                o.lathe(M, W.P(m + e * .88, 0, 1.75)[::2], [(.15, S.y + 9.8), (.09, S.y + 10), (.09, S.y + 12.6), (.16, S.y + 12.8), (.16, S.y + 13.0)], 6, TRIM)
        W.plate(shapely.Polygon([(m - 1.1, 12.9), (m + 1.1, 12.9), (m, 15.7)]).difference(_tip(m, 1.52, 9.8, 13.72, .7)), 1.95, 1.2, TRIM)
        _slopes(W, m, 1.1, 12.9, 15.7, 1.9, 2.05, .12, 3)
        if tall:  # over the aisles it stands free, and has flanks
            _band(W, x0, x1, 43.9, 44.3, (), PINK, 1.2)
            _panel(W, x0 + .2, x1 - .2, 44.7, 47.1, "w", 1.2)
            if fine:
                W.plate(foils(m, 45.9, .95, 4, 0, 3).difference(foils(m, 45.9, .78, 4, 0, 3)), 1.45, 1.2, TRIM)
                saint(M, W.P(m, 0, 1.35)[::2], S.y + 45.1, 1.6, W.n, int(m) + 1, "t")
    # panels on what is left
    for y0, y1, look in ((2.2, 7.2, "p"), (7.9, 12.2, "l"), (12.6, 16.8, "p"), (17.3, 20.6, "l"), (20.8, 24.2, "wp")):
        _row(W, 0, W.L, y0, y1, taken, 1.0, look)
    for y0, y1 in ((31.5, 36.0), (36.3, 40.6)):
        _row(W, X(-7.4), X(7.4), y0, y1, taken, 1.1, "lp")
    _foot(W, 0, W.L, taken, high=1.7)
    _ledges(W, 0, W.L, [7.6, 12.5, 17.1], taken, .3, .3)
    _ledges(W, 0, W.L, [25.35], [q for q in taken if q[2] < 0], .55, .6)
    _band(W, 0, W.L, 24.3, 24.8, [q for q in taken if q[2] < 0], GREEN, dots=True)
    _ledges(W, X(-7.4), X(7.4), [41.3, 44.3], (), .4, .45)
    _band(W, X(-7.4), X(7.4), 40.65, 40.9, (), PINK)
    W.box(X(-7.4), X(7.4), 41.3, 41.7, 0, .1, TRIM)
    n = 9  # painters and builders look out of a row of small frames
    for i in range(n):
        a = X(-7.3) + 14.6 * i / n
        _panel(W, a + .08, a + 14.6 / n - .08, 41.9, 43.8, "w")
        if fine:
            W.plate(foils(a + 7.3 / n, 42.85, .68, 4, 0, 2).difference(foils(a + 7.3 / n, 42.85, .54, 4, 0, 2)), .22, 0, TRIM)
            with wearing(M, BLANK=(K.GOLD, "#b9943f", 0)):
                W.flat(foils(a + 7.3 / n, 42.85, .54, 4, 0, 2), .08, BLANK)
            saint(M, W.P(a + 7.3 / n, 0, .16)[::2], S.y + 42.3, 1.15, W.n, i, "t")
    # the low gable
    t = shapely.Polygon([(X(-7.3), 44.45), (X(7.3), 44.45), (X(0), 48.6)])
    W.flat(t, .03, GREEN)
    W.flat(t.buffer(-.35, join_style="mitre").difference(shapely.Point(X(0), 46.2).buffer(1.45, quad_segs=6)), .06, BLANK)
    W.flat(t.buffer(-.75, join_style="mitre").difference(shapely.Point(X(0), 46.2).buffer(1.7, quad_segs=6)), .09, PINK)
    W.plate(shapely.Point(X(0), 46.2).buffer(1.3, quad_segs=6).difference(shapely.Point(X(0), 46.2).buffer(1.0, quad_segs=6)), .4, 0, TRIM)
    if fine:
        saint(M, W.P(X(0), 0, .2)[::2], S.y + 45.4, 1.6, W.n, 2, "t")
    # galleries: level at the sides, raking over the gable, level and further out on the piers
    for v0, v1 in ((-18.6, -11.1), (11.1, 18.6)):
        _gallery(W, base, X(v0), X(v1), z=.0, out=1.1, step=1.25)
    for v0, v1, y in ((-22.1, -18.6, base), (18.6, 22.1, base), (-11.1, -7.4, high), (7.4, 11.1, high)):
        _crown(M, S, v0, v1, y)
    for s in (-1, 1):
        W.box(*sorted((X(s * 7.4), X(s * 11.1))), base - .1, base + 1.95, 0, 1.24, BLANK)
        _gallery(W, base, *sorted((X(s * 7.4), X(s * 11.1))), z=1.2, out=1.0, step=1.2, e0=float(s < 0), e1=float(s > 0))
    for k in (-1, 1):
        a, b = sorted((X(0), X(k * 7.4)))
        _gallery(W, 45.4 if k < 0 else 49.4, a, b, z=.1, out=1.1, step=1.2, rake=4.0 * (1 if k < 0 else -1))
    # behind it: the flanks of its middle, its back, what covers it
    for s in (1, -1):
        V = Wall(M, S, *(((1.2, 11.1), (4.6, 11.1)) if s > 0 else ((4.6, -11.1), (1.2, -11.1))))
        V.plate(shapely.box(0, DECK, V.L, high), 0, 0, BLANK)
        for y0, y1, look in ((35.6, 39.0, "b"), (39.8, 43.0, "b"), (44.7, 47.1, "w")):
            _panel(V, .3, V.L - .3, y0, y1, look)
        for y in (39.4, 43.6):
            V.ledge(y, .35, .25)
        E = Wall(M, S, *(((1.2, B), (4.0, B)) if s > 0 else ((4.0, -B), (1.2, -B))))
        E.plate(shapely.box(0, S.low, E.L, base), 0, 0, BLANK)
        _foot(E, 0, E.L)
        for q in pier + [(8.1, 16.3, "p")]:
            _panel(E, .25, E.L - .25, *q)
        for y in (7.8, 17.1, 20.9, 24.5, 25.6):
            E.ledge(y, .35, .25)
        J = Wall(M, S, *(((4.0, B), (4.0, AISLE - 1)) if s > 0 else ((4.0, -AISLE + 1), (4.0, -B))))
        J.plate(shapely.box(0, S.low, J.L, base + 1.9), 0, 0, BLANK)
    R = Wall(M, S, (4.6, 11.1), (4.6, -11.1))
    R.plate(shapely.union_all([shapely.box(0, DECK, 22.2, high), shapely.Polygon([(3.5, high - .01), (18.7, high - .01), (11.1, peak + 1.8)])]), 0, 0, BRICKS)
    for s in (1, -1):
        _slope(M, S, [((.4, 0), peak + 1.75), ((4.7, 0), peak + 1.75), ((4.7, s * 7.6), high - .05), ((.4, s * 7.6), high - .05)], LEVEL)
    o.cross(M, S.w(1.5, 0), S.y + peak + 1.9, 3.6, tuple(W.d), kind=IRON)


def _crown(M, S, v0, v1, y, sides=(0, 1, 2, 3)) -> None:
    """The gallery round the head of one of the front's piers, on its three free sides, and its floor."""
    for i in sides:
        p, q = (((0, v0), (0, v1)), ((0, v1), (4.6, v1)), ((4.6, v0), (0, v0)), ((4.6, v1), (4.6, v0)))[i]
        W = Wall(M, S, p, q)
        W.plate(shapely.box(0, y - .05, W.L, y + 1.9), 0, 0, BLANK)
        _gallery(W, y, z=0, out=1.0, step=1.15, e0=1, e1=1 if len(sides) > 2 else (.0 if i else 1))
    _slope(M, S, [((-1, v0 - 1), y + 1.9), ((5.6, v0 - 1), y + 1.9), ((5.6, v1 + 1), y + 1.9), ((-1, v1 + 1), y + 1.9)], LEVEL)


def _square(W: Wall, x, y, r) -> None:
    """The square frame a wheel sits in, with a round piece in each corner."""
    for a, z, kind in ((r, .025, GREEN), (r - .22, .05, BLANK), (r - .5, .075, PINK), (r - .72, .1, BLANK)):
        g = shapely.box(x - a, y - a, x + a, y + a).difference(shapely.Point(x, y).buffer(r * .86, quad_segs=7))
        W.flat(g, z, kind)
    if W.M.fine:
        for i in (-1, 1):
            for j in (-1, 1):
                W.flat(shapely.Point(x + i * r * .72, y + j * r * .72).buffer(r * .11, quad_segs=3), .125, GREEN)


def _wheel(W: Wall, x, y, r, R, fine) -> None:
    """A rose far back in a funnel of coloured rings."""
    if fine:
        rose(W, x, y, r, 1.0, 16 if r > 2 else 12)
    else:
        W.flat(shapely.Point(x, y).buffer(r * 1.15, quad_segs=4), -.98, GLASS)
        for k in range(8):
            a = k * math.pi / 4
            quad(W.M, [W.P(x + i * math.cos(a) * r - j * math.sin(a) * .1, y + i * math.sin(a) * r + j * math.cos(a) * .1, -.8) for i, j in ((0, -1), (1, -1), (1, 1), (0, 1))], W.face, TRIM)
    n = 36 if fine else 14
    t = np.arange(n + 1) * 2 * math.pi / n
    Q = [(r * 1.08, -.9, TRIM), (r + (R - r) * .30, -.62, GREEN), (r + (R - r) * .58, -.22, TRIM), (r + (R - r) * .66, .1, PINK), (r + (R - r) * .82, .26, TRIM), (R, .34, TRIM), (R, 0, TRIM)]
    for (r0, z0, kind), (r1, z1, _) in zip(Q, Q[1:]):
        for i, (a, b) in enumerate(zip(t, t[1:])):
            m = (a + b) / 2
            n_ = tuple(W.n[k // 2] * (r1 - r0) - W.d[k // 2] * math.cos(m) * (z1 - z0) if k != 1 else -math.sin(m) * (z1 - z0) for k in range(3))
            quad(W.M, [W.P(x + q * math.cos(k), y + q * math.sin(k), z) for q, k, z in ((r0, a, z0), (r0, b, z0), (r1, b, z1), (r1, a, z1))], n_, kind if kind != GREEN or i % 2 else BLANK)


def _octagon(u, v, a, turn=0.0) -> list:
    """Its corners, `a` from the middle to a side, so that the walls between them run left to right seen from outside."""
    return [(u + a / C8 * math.cos(k + turn), v + a / C8 * math.sin(k + turn)) for k in math.pi / 8 - np.arange(8) * math.pi / 4]


def _side(M, S, u, v, a, k) -> Wall:
    """The side of an octagon that looks along the angle k: 0 is on into the church, a quarter turn to the right."""
    m, d = (u + a * math.cos(k), v + a * math.sin(k)), (math.sin(k), -math.cos(k))
    return Wall(M, S, (m[0] - d[0] * a * T8, m[1] - d[1] * a * T8), (m[0] + d[0] * a * T8, m[1] + d[1] * a * T8))


def _vault(M, S, u, v, prof, faces, kind=PITCHED) -> None:
    """A dome of flat sides: `prof` are (half breadth, height); `faces` the ways its sides look."""
    q = np.array(prof, float)
    d = np.gradient(q, axis=0)
    d /= np.hypot(*d.T)[:, None]
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
    turn = math.atan2(S.e[1], S.e[0])
    c = S.w(u, v)
    for k in faces:
        t = k + turn
        f, g = (math.cos(t), math.sin(t)), (-math.sin(t), math.cos(t))
        xs = (-1, 1)
        P = np.array([[(c[0] + f[0] * a + g[0] * x * a * T8, S.y + y, c[1] + f[1] * a + g[1] * x * a * T8) for x in xs] for a, y in q])
        N = np.array([[(f[0] * n[1], -n[0], f[1] * n[1])] * 2 for n in d])
        U = np.array([[(100 + x * a * T8, 100 - s) for x in xs] for (a, _), s in zip(q, run)])
        o.sheet(M, P, N, kind, U)


def _dome(M, S, fine) -> None:
    """The drum with a round window in each side, the rough wall over it that was to have a gallery and got it on one side only, the dome with its ribs, the lantern."""
    top, rough = 54.0, 60.2
    turn = math.atan2(S.e[1], S.e[0])
    c = S.w(CU, CV)
    a8 = np.arange(8) * math.pi / 4
    for k in a8:
        W = _side(M, S, CU, CV, DRUM, k)
        m = W.L / 2
        W.plate(shapely.box(0, 24, W.L, top).difference(shapely.Point(m, 50.0).buffer(3.1, quad_segs=7 if fine else 3)), 0, -.8, BLANK)
        taken = [_eye(W, m, 50.0, 2.15, 3.5, 1.2, True)]
        for x0, x1 in ((-.186, 1.5), (W.L - 1.5, W.L + .186)):  # the corners
            W.box(x0, x1, 33, top, 0, .45, BLANK)
            for y0, y1 in ((34.6, 39.4), (39.8, 44.2), (46.2, 49.8), (50.1, 53.4)):
                _panel(W, x0 + .2, x1 - .2, y0, y1, "g", .45)
            taken.append((x0, x1, 0, 99))
        for y0, y1 in ((46.2, 49.8), (50.1, 53.4), (34.6, 39.4), (39.8, 44.0)):
            _row(W, 0, W.L, y0, y1, taken, 2.05, "l")
        W.box(0, W.L, 44.3, 44.9, 0, .5, TRIM)
        _band(W, 0, W.L, 44.35, 44.85, (), GREEN, .5, True)
        W.box(-.5, W.L + .5, 44.9, 45.9, 0, 1.1, TRIM, top=.3)
        W.box(-.2, W.L + .2, top - .35, top + .1, 0, .6, TRIM, top=.1)
        V = _side(M, S, CU, CV, DRUM - .55, k)
        if abs(k - math.pi / 4) < .1:  # the side to the south-east has its gallery: Michelangelo called it a cage for crickets
            V.plate(shapely.box(0, top, V.L, rough), 0, 0, BLANK)
            V.box(-.3, V.L + .3, top + .1, top + .9, 0, 1.3, TRIM, top=.1)
            _band(V, 0, V.L, top + .25, top + .7, (), GREEN, 1.3, True)
            n = 13
            s = V.L / n
            V.plate(shapely.box(0, top + .9, V.L, rough - .6).difference(shapely.union_all([shapely.union_all([shapely.box(s * i + .28, top + 1.5, s * (i + 1) - .28, top + 3.6), shapely.Point(s * (i + .5),
                    top + 3.6).buffer(s / 2 - .28, quad_segs=3 if fine else 1)]) for i in range(n)])), 1.2, .8, TRIM)
            V.box(-.4, V.L + .4, rough - .6, rough + .35, 0, 1.7, TRIM, top=.1)
            with wearing(M, BLANK=(K.PLASTER, "#7d7870", 0)):
                V.plate(shapely.box(0, top + .9, V.L, rough - .6), .05, .05, BLANK)
            for x0, x1 in ((0, 1.7), (V.L - 1.7, V.L)):
                V.box(x0, x1, top + .1, rough - .6, 0, 1.45, TRIM)
                _panel(V, x0 + .25, x1 - .25, top + 1.4, rough - 1, "g", 1.45)
        else:
            V.plate(shapely.box(0, top, V.L, rough), 0, 0, BRICKS)
            V.box(0, V.L, rough - .9, rough, 0, .45, BRICKS, top=.3)
            for x in np.arange(1.6, V.L - 1.4, 1.15 if fine else 3):  # stubs of the beams it was to stand on
                V.box(x, x + .55, top + 2.6, top + 3.2, 0, .6, BRICKS)
            for x0, x1 in ((-.165, 1.6), (V.L - 1.6, V.L + .165)):
                V.box(x0, x1, top, rough - .9, 0, .4, BRICKS)
        # the tiles hang over it a little
        _slope(M, S, [((CU + (DRUM + .5) / C8 * math.cos(k + e * math.pi / 8), CV + (DRUM + .5) / C8 * math.sin(k + e * math.pi / 8)), top + .1) for e in (-1,
                1)] + [((CU + (DRUM - 1) / C8 * math.cos(k + e * math.pi / 8), CV + (DRUM - 1) / C8 * math.sin(k + e * math.pi / 8)), top + .11) for e in (1, -1)], TRIM)
    # five parts of eight arcs: the curve of a "pointed fifth"
    R, y0, back = 44.2, 54.0, 16.4
    ys = np.linspace(rough - .1, 91.2, 26 if fine else 10)
    prof = [((math.sqrt(R * R - (y - y0) ** 2) - back) * C8, float(y)) for y in ys]
    _vault(M, S, CU, CV, prof, a8)
    rib = [((a / C8), S.y + y) for a, y in prof]
    o.great_ribs(M, c, rib, 8, .95, .95, TRIM, turn + math.pi / 8)
    for k in a8 + math.pi / 8:  # each stands on a block of marble
        p = S.w(CU + rib[0][0] * math.cos(k) * .995, CV + rib[0][0] * math.sin(k) * .995)
        d = S.w(CU + math.sin(k), CV - math.cos(k))
        d = np.array(d) - S.w(CU, CV)
        M.box(p, d, (1.15, 1.25), S.y + rough - 1.0, S.y + rough + 2.2, TRIM, under=True)
        M.box(p, d, (1.3, 1.4), S.y + rough + 2.2, S.y + rough + 2.55, TRIM, under=True)
    if fine:  # holes that air the space between its two shells
        for i in (4, 12, 19):
            (a, y), (b, y2) = prof[i], prof[i + 1]
            for k in a8:
                for j in (-1, 0, 1):
                    t = k + turn
                    p = (c[0] + math.cos(t) * (a - .2) - math.sin(t) * j * a * T8 * .52, c[1] + math.sin(t) * (a - .2) + math.cos(t) * j * a * T8 * .52)
                    M.box(p, (-math.sin(t), math.cos(t)), (.34, .3), S.y + y, S.y + y + .75, IRON)
    _lantern(M, S, c, turn, fine)


def _lantern(M, S, c, turn, fine) -> None:
    """Eight tall windows between eight leaning buttresses, a crown of niches, a fluted spire, and on it the ball of gilt copper and a cross: 114.5 m."""
    y, a8 = S.y, np.arange(8) * math.pi / 4 + turn
    k8 = turn + math.pi / 8
    o.lathe(M, c, [(6.2, y + 90.3), (7.6, y + 90.9), (7.6, y + 91.5), (3, y + 91.55)], 8, TRIM, k8, crease=.3)
    ring = [(c[0] + 7.35 * math.cos(t), c[1] + 7.35 * math.sin(t)) for t in k8 - np.arange(8) * math.pi / 4]
    for h in (91.9, 92.25, 92.55) if fine else ():
        o.moulding(M, ring, [(0, y + h), (0, y + h + .05), (-.05, y + h + .05), (-.05, y + h), (0, y + h)], True, IRON)
    for p, q in zip(ring, ring[1:] + ring[:1]) if fine else ():
        for i in range(4):
            M.box((p[0] + (q[0] - p[0]) * i / 4, p[1] + (q[1] - p[1]) * i / 4), (1, 0), (.04, .04), y + 91.5, y + 92.6, IRON)
    o.lathe(M, c, [(3.1, y + 91.5), (3.1, y + 92.3), (2.95, y + 92.4), (2.95, y + 99.4)], 8, TRIM, k8, crease=.3)
    for t in a8:
        d = (math.sin(t), -math.cos(t))
        p = (c[0] + math.cos(t) * 2.95 * C8, c[1] + math.sin(t) * 2.95 * C8)
        o.opening(M, p, d, 0, 1.15, y + 92.6, y + 98.6, 2, GLASS, frame=.16, fine=fine, proud=.14, o=.03)
        t += math.pi / 8
        f, g = np.array([math.cos(t), math.sin(t)]), np.array([math.sin(t), -math.cos(t)])
        M.box(np.array(c) + f * 3.1, g, (.34, .5), y + 91.5, y + 99.4, TRIM)
        # a buttress: a pier with a scroll that climbs from it to the wall
        pts = [(5.9, 91.5), (5.9, 95.0), (5.5, 95.6), (4.9, 95.4), (4.4, 95.9), (3.9, 97.2), (3.4, 98.2), (3.0, 98.4), (3.0, 91.5)]
        for s in (-1, 1):
            q = [(c[0] + f[0] * r + g[0] * s * .34, y + h, c[1] + f[1] * r + g[1] * s * .34) for r, h in pts]
            for a, b in zip(q[1:], q[2:]):
                quad(M, [q[-1], a, b], (g[0] * s, 0, g[1] * s), TRIM)
            quad(M, [q[-1], q[0], q[1]], (g[0] * s, 0, g[1] * s), TRIM)
        for (r0, h0), (r1, h1) in zip(pts[:-2], pts[1:-1]):
            quad(M, [(c[0] + f[0] * r + g[0] * s * .34, y + h, c[1] + f[1] * r + g[1] * s * .34) for r, h, s in ((r0, h0, -1), (r0, h0, 1), (r1, h1, 1), (r1, h1, -1))], (f[0] * (h1 - h0), r0 - r1, f[1] * (h1 - h0)), TRIM)
        if fine:
            o.finial(M, np.array(c) + f * 5.55, y + 95.5, 1.5)
            with wearing(M, GLASS=(K.PLASTER, "#8f897e", 0)):
                for e in (-.2, .2):
                    b = t + e
                    o.opening(M, (c[0] + math.cos(b) * 3.22, c[1] + math.sin(b) * 3.22), (math.sin(b), -math.cos(b)), 0, .6, y + 101.15, y + 102.5, 2, GLASS, frame=.1, fine=True, proud=.1, o=.03, sill=False)
            o.lathe(M, np.array(c) + f * 3.6, [(.3, y + 103.0), (.3, y + 104.2), (.12, y + 104.4), (.2, y + 104.9), (0, y + 105.4)], 6, TRIM)
    o.lathe(M, c, [(3.0, y + 99.0), (3.5, y + 99.2), (3.5, y + 100.0), (4.2, y + 100.4), (4.2, y + 100.9), (3.3, y + 101.0), (3.3, y + 102.6), (3.7, y + 102.8), (3.7, y + 103.1), (2.6, y + 103.2)],
            16 if fine else 8, TRIM, k8, crease=.3)
    o.lathe(M, c, [(2.7, y + 103.1), (2.3, y + 104.2), (1.2, y + 107.6), (.45, y + 109.9)], 16 if fine else 8, TRIM, k8, crease=1, lobes=8 if fine else 0, depth=.12)
    o.lathe(M, c, [(.4, y + 109.8), (.75, y + 110.0), (.35, y + 110.4)], 10, GILT)
    o.lathe(M, c, [(1.15 * math.sin(t), y + 111.4 - 1.15 * math.cos(t)) for t in np.linspace(.2, math.pi, 10 if fine else 6)], 20 if fine else 8, GILT, crease=3)
    o.cross(M, c, y + 112.4, 2.1, tuple(np.array([math.sin(turn), -math.cos(turn)])), ball=False)


def _tribune(M, S, k, fine) -> None:
    """One of the three arms: five sides of an octagon with a ring of chapels, over them the narrower octagon under half a dome, and between the two walls that prop it."""
    u, v = CU + OUT * math.cos(k), CV + OUT * math.sin(k)
    five = [k + (i - 2) * math.pi / 4 for i in range(5)]
    for i, t in enumerate(five):
        W = _side(M, S, u, v, REACH, t)
        m = W.L / 2
        light = (m, 2.0, 7.4, 17.6, 21.6)
        W.plate(shapely.box(0, S.low, W.L, LOW).difference(_tip(m, 2.0, 7.4, 17.6, .95)), 0, -.9, BLANK)
        taken = _tall(W, *light)
        many = len(taken) + 2
        for x0, x1 in ((-.165, 1.2), (W.L - 1.2, W.L + .165)):
            W.box(x0, x1, S.low, LOW - 1, 0, .4, BLANK)
            _foot(W, x0, x1, z=.4)
            for y0, y1, look in ((2, 5.4, "g"), (6.2, 11.2, "p"), (11.9, 15.6, "g"), (16.4, 22, "p")):
                _panel(W, x0 + .2, x1 - .2, y0, y1, look, .4)
            taken.append((x0, x1, -1, 60))
        for x in (m - 3.95, m + 3.95):  # a great blind arch to either side of the window
            taken.append(_blind(W, x, 4.4, 16.2, 22.3, fine))
        for y0, y1, look in ((1.6, 5.4, "l"), (6.2, 11.2, "wp"), (11.9, 15.6, "l")):
            _row(W, 0, W.L, y0, y1, taken, 1.5, look)
        for y in (5.8, 11.6, 16.1):
            _ledges(W, 0, W.L, [y], taken[:many], .32, .24)
            _band(W, 0, W.L, y - .62, y - .36, taken[:many], PINK if y == 11.6 else GREEN)
        _foot(W, 0, W.L, taken)
        _band(W, 0, W.L, 22.45, 22.9, taken[many - 2:many], GREEN)
        W.box(-.1, W.L + .1, LOW - 1.0, LOW - .45, 0, .65, TRIM)
        W.box(-.35, W.L + .35, LOW - .45, LOW, 0, 1.0, TRIM, top=.1)
        if fine:
            for x in np.arange(.3, W.L, .62):
                W.box(x - .13, x + .13, LOW - .85, LOW - .45, .6, .88, TRIM)
        # upper wall
        V = _side(M, S, u, v, INNER, t)
        m = V.L / 2
        V.plate(shapely.box(0, LOW - 2, V.L, DECK - 1.6).difference(_tip(m, 1.7, 25.2, 29.2, .95)), 0, -.8, BLANK)
        window(V, m, 1.7, 25.2, 29.2, 2, .8, hood=fine)
        taken = [(m - 1.05, m + 1.05, 20, 29.4), _blind(V, m, 5.0, 25.2, 30.7, fine, True), (m - 2.7, m + 2.7, 20, 31)]
        _row(V, .9, V.L - .9, 25.4, 30.6, taken, 1.0, "p")
        for x0, x1 in ((-.124, .8), (V.L - .8, V.L + .124)):
            V.box(x0, x1, LOW, DECK - 1.6, 0, .3, BLANK)
            _panel(V, x0 + .1, x1 - .1, 25.4, 30.6, "g", .3)
        _gallery(V, DECK - 1.6, z=.25, out=1.0, step=1.2, e0=T8 * 1.25, e1=T8 * 1.25)
        _slope(M, S, [((u + a / C8 * math.cos(t + e * math.pi / 8), v + a / C8 * math.sin(t + e * math.pi / 8)), y) for a, e, y in ((INNER + 1.2, -1, DECK + .3), (INNER + 1.2, 1, DECK + .3), (INNER - 1, 1,
                DECK + .35), (INNER - 1, -1, DECK + .35))], LEVEL)
        _slope(M, S, [((u + a / C8 * math.cos(t + e * math.pi / 8), v + a / C8 * math.sin(t + e * math.pi / 8)), y) for a, e, y in ((REACH + .8, -1, LOW), (REACH + .8, 1, LOW), (INNER, 1, LOW + .9), (INNER, -1, LOW + .9))])
        if i < 4:  # a wall that leans on the corner, under a roof of its own
            _prop(M, S, u, v, t + math.pi / 8, fine)
    a = np.linspace(0, math.pi / 2, 12 if fine else 6)
    prof = [((INNER - .5) * math.cos(t) ** .92 if t < 1.57 else .02, DECK + .4 + 11.4 * math.sin(t)) for t in a[:-1]] + [(.25, DECK + 11.8)]
    _vault(M, S, u, v, prof, five + [k + 3 * math.pi / 4, k - 3 * math.pi / 4])
    o.finial(M, S.w(u, v), S.y + DECK + 11.6, 2.2)


def _prop(M, S, u, v, t, fine) -> None:
    f = (math.cos(t), math.sin(t))
    g = (-f[1], f[0])
    at = lambda r, w: (u + f[0] * r + g[0] * w, v + f[1] * r + g[1] * w)
    r0, r1, h = INNER / C8 - .2, REACH / C8 - .9, .75
    for s in (-1, 1):
        W = Wall(M, S, *((at(r0, h), at(r1, h)) if s > 0 else (at(r1, -h), at(r0, -h))))
        W = W if W.n @ (np.array(S.w(*at(r0, s * 2))) - S.w(*at(r0, 0))) > 0 else Wall(M, S, *((at(r1, h), at(r0, h)) if s > 0 else (at(r0, -h), at(r1, -h))))
        near = np.hypot(*(np.array(W.a) - S.w(*at(r0, s * h)))) < .1
        X = (lambda x: x) if near else (lambda x: W.L - x)
        tri = shapely.Polygon([(X(0), LOW - .5), (X(W.L), LOW - .5), (X(W.L), LOW + 1.6), (X(0), DECK - 1.7)])
        W.plate(tri, 0, 0, BLANK)
        W.flat(tri.buffer(-.35, join_style="mitre"), .025, GREEN)
        W.flat(tri.buffer(-.62, join_style="mitre"), .05, BLANK)
        if fine:
            W.flat(tri.buffer(-1.3, join_style="mitre"), .075, PINK)
    e = Wall(M, S, at(r1, h), at(r1, -h))
    e = e if e.n @ (np.array(S.w(*at(r1 + 1, 0))) - S.w(*at(r1, 0))) > 0 else Wall(M, S, at(r1, -h), at(r1, h))
    e.box(-.15, e.L + .15, LOW - .3, LOW + 1.8, -1.2, .15, TRIM)
    _panel(e, .1, e.L - .1, LOW + .3, LOW + 1.5, "d", .15)
    top = lambda r: LOW + 1.75 + (DECK - 1.55 - LOW - 1.75) * (r1 - r) / (r1 - r0)
    for s in (-1, 1):
        _slope(M, S, [(at(r0, s * (h + .25)), top(r0)), (at(r1 - .2, s * (h + .25)), top(r1 - .2)), (at(r1 - .2, 0), top(r1 - .2) + .45), (at(r0, 0), top(r0) + .45)])
        a, b = at(r0, s * (h + .25)), at(r1 - .2, s * (h + .25))
        q = [(*S.w(*p), y) for p, y in ((a, top(r0)), (b, top(r1 - .2)), (b, top(r1 - .2) - .3), (a, top(r0) - .3))]
        quad(M, [(x, S.y + y, z) for x, z, y in q], tuple(np.array([S.w(*at(0, s))[0] - S.w(u, v)[0], 0, S.w(*at(0, s))[1] - S.w(u, v)[1]])), TRIM)


def _blind(W: Wall, x, w, y0, y1, fine, open_=False) -> tuple:
    """A round arch that is only drawn: a rim that stands out, and two or three slabs with round heads in the green field under it."""
    s = 6 if fine else 3
    A = lambda a: shapely.union_all([shapely.box(x - a, y0, x + a, y1 - w / 2), shapely.Point(x, y1 - w / 2).buffer(a, quad_segs=s)])
    g = A(w / 2)
    ring = g.difference(A(w / 2 - .42))
    W.plate(ring, .3, 0, TRIM)
    field = A(w / 2 - .42)
    if open_:
        field = field.difference(_tip(x, 2.0, y0 - 1, y1 - 1.3, .95))
    W.flat(field, .025, GREEN)
    if fine:
        W.flat(A(w / 2 + .3).difference(g).intersection(shapely.box(x - w, y1 - w / 2, x + w, y1 + 1)), .025, PINK)
    n = 2
    a = w / 2 - .42
    for i in range(n):
        q = shapely.box(x - a + 2 * a * i / n + .16, y0 + .2, x - a + 2 * a * (i + 1) / n - .16, y1).intersection(A(w / 2 - .66))
        if open_:
            q = q.difference(_tip(x, 2.4, y0 - 1, y1 - 1.1, .95))
        W.flat(q, .05, BLANK)
        if fine and not open_:
            c = x - a + 2 * a * (i + .5) / n
            _loz(W, c, y0 + (y1 - y0) * .42, .28, .36, .075, PINK)
    return x - w / 2 - .1, x + w / 2 + .1, y0, y1 + .1


def _corners(M, S, fine) -> None:
    """In the four angles of the crossing: a stretch of the lower wall that takes the gallery round, and on it a small round temple of niches under a roof of tiles."""
    for i, j in ((-1, 1), (1, 1), (1, -1), (-1, -1)):
        flip = lambda u, v: (CU + i * (CU - u), (v - CV) * j + CV)
        pts = [flip(*p) for p in ((LONG - .5, AISLE), (LONG + .8, 24.6), (85.3, 27.4), (90.2, 27.4))]
        pts = [flip(LONG - .5, 17.5)] * (i > 0) + pts  # (to the east there is no aisle to end on)
        if i * j > 0:
            pts = pts[::-1]
        for p, q in zip(pts, pts[1:]):
            W = Wall(M, S, p, q)
            c = np.array(S.w(*flip(90, 18)))
            if W.n @ (W.a - c) < 0:
                W = Wall(M, S, q, p)
            W.plate(shapely.box(0, S.low, W.L, DECK + .3), 0, 0, BLANK)
            taken = [_blind(W, W.L / 2, W.L - 1.2, y0, y1, fine) for y0, y1 in ((17.6, 22.6), (25.0, 30.2))] if W.L > 4 else []
            for y0, y1, look in ((1.6, 5.4, "l"), (6.2, 11.2, "wp"), (11.9, 17.2, "l"), (17.8, 23.0, "wp"), (24.8, 30.7, "l")):
                _row(W, .1, W.L - .1, y0, y1, taken, 1.4, look)
            for y in (5.8, 11.6, 17.5, 23.6, 24.4):
                W.ledge(y, .32, .28)
            _foot(W, 0, W.L)
            _gallery(W, DECK - 1.6, z=0, out=1.0, step=1.2, e0=.2, e1=.2)
        M.level([S.w(*p) for p in pts + ([flip(100, 24), flip(100, 14), flip(90, 9)] if i * j < 0 else [flip(90, 9), flip(100, 14), flip(100, 24)])], S.y + DECK + .3, LEVEL)
        t = math.atan2(j, i)
        q = (CU + (DRUM - .1) * math.cos(t), CV + (DRUM - .1) * math.sin(t))
        c, r, y = S.w(*q), 6.0, S.y
        turn = math.atan2(S.e[1], S.e[0]) + t
        n = 20 if fine else 10
        o.lathe(M, c, [(r + .3, y + DECK), (r + .3, y + DECK + .8), (r, y + DECK + .9), (r, y + 38.6)], n, BLANK, turn - math.pi / 2, math.pi)
        o.lathe(M, c, [(r, y + 38.4), (r + .4, y + 38.6), (r + .4, y + 39.0), (r + .9, y + 39.3), (r + .9, y + 39.7), (r, y + 39.75)], n, TRIM, turn - math.pi / 2, math.pi, crease=.3)
        o.lathe(M, c, [(r + .85, y + 39.65), (r * .5, y + 42.4), (.15, y + 44.2)], n, PITCHED, turn - math.pi / 2, math.pi, crease=2)
        for a in np.arange(-2, 3) * math.pi / 5.6 + turn:  # five shells in niches, columns in pairs between
            d = (math.sin(a), -math.cos(a))
            p = (c[0] + math.cos(a) * r * .985, c[1] + math.sin(a) * r * .985)
            with wearing(M, GLASS=(K.PLASTER, "#8b857a", 0)):
                o.opening(M, p, d, 0, 1.75, y + DECK + 1.5, y + 37.9, 2, GLASS, frame=.2, fine=fine, proud=.16, o=.04)
        for a in (np.arange(-2.5, 3) * math.pi / 5.6 + turn) if fine else ():
            for e in (-.05, .05):
                o.lathe(M, (c[0] + math.cos(a + e) * (r + .22), c[1] + math.sin(a + e) * (r + .22)), [(.26, y + DECK + .9), (.2, y + DECK + 1.2), (.19, y + 37.7), (.32, y + 38.3), (.32, y + 38.5)], 7, TRIM)


def _cathedral(M, S, fine) -> None:
    _sides(M, S, fine)
    _front(M, S, fine)
    for k in (0, math.pi / 2, -math.pi / 2):
        _tribune(M, S, k, fine)
    _corners(M, S, fine)
    _dome(M, S, fine)


# ------------------------------------------------------------------------------------------------ the bell tower

def _campanile(M, S, fine) -> None:
    """Five storeys, square, with an eight-sided pier up each corner; the windows grow from storey to storey. Reliefs in hexagons and lozenges below, saints in niches over them, and no spire."""
    H, P, a = 6.45, 5.62, 1.62  # to its walls, to the middle of a pier, a pier's half breadth
    mid, base = 7.22, 78.2
    cuts = [0, 7.6, 14.0, 20.6, 27.6, 41.2, 55.4, base]
    for k in range(4):
        W = _side4(M, S, mid, H, k * math.pi / 2)
        m, door = W.L / 2, k == 2
        holes = [_tip(m + s * 1.95, 1.9, y, y + 6.0, .8) for y in (30.4, 44.4) for s in (-1, 1)] + [_tip(m, 4.0, 58.4, 69.6, .8)]
        niches = [_tip(m + s * 2.15, 1.35, 15.2, 18.9, .8) for s in (-1.5, -.5, .5, 1.5)]
        entry = [_tip(m, 1.7, 1.2, 4.6, .6)] if door else []
        W.plate(shapely.box(0, S.low, W.L, base).difference(shapely.union_all(holes + niches + entry)), 0, -1.0, BLANK)
        e0, e1 = m - P + a, m + P - a  # what shows between the piers
        _foot(W, e0, e1, [(m - 1.3, m + 1.3, 0, 9)] if door else (), high=1.9, green=False)
        gate = [(m - 1.5, m + 1.5, 0, 9.2)] if door else []
        # the reliefs
        n = 7
        for y0, y1, look in ((2.7, 5.9, "hex"), (9.3, 12.8, "loz")):
            for i in range(n):
                x0, x1 = e0 + (e1 - e0) * i / n + .08, e0 + (e1 - e0) * (i + 1) / n - .08
                if any(q[0] < x1 and q[1] > x0 and q[3] > y0 for q in gate):
                    continue
                x, y = (x0 + x1) / 2, (y0 + y1) / 2
                _lay(W, x0, x1, y0, y1, .025, GREEN)
                _lay(W, x0 + .1, x1 - .1, y0 + .1, y1 - .1, .05, PINK if look == "loz" else BLANK)
                g = shapely.Polygon([(x + .43 * math.cos(t), y + .5 * math.sin(t)) for t in np.arange(6) * math.pi / 3 + math.pi / 2]) if look == "hex" else shapely.Polygon([(x - .4, y), (x, y - .72), (x + .4, y), (x, y + .72)])
                W.plate(g.difference(g.buffer(-.1)) if fine else g, .16, 0, TRIM)
                if fine:
                    W.flat(g.buffer(-.1), .08, BLANK if look == "hex" else GREEN)
                    o.lathe(M, W.P(x, 0, .1)[::2], [(.14, S.y + y - .28), (.2, S.y + y - .1), (.1, S.y + y + .1), (.1, S.y + y + .28), (0, S.y + y + .32)], 5, TRIM)
        for y0, y1, kind, dots in ((2.1, 2.55, GREEN, 0), (6.1, 6.6, PINK, 0), (6.7, 7.1, GREEN, 1), (7.9, 8.3, GREEN, 0), (8.4, 9.0, PINK, 0), (12.95, 13.35, GREEN, 1)):
            _band(W, e0, e1, y0, y1, gate, kind, dots=bool(dots))
        # saints, and over them hollows with nobody in
        for i, s in enumerate((-1.5, -.5, .5, 1.5)):
            x = m + s * 2.15
            with wearing(M, BLANK=(K.STONE, "#a5776c", WHOLE)):
                W.flat(niches[i], -.7, BLANK)
            W.plate(shapely.box(x - .98, 14.7, x + .98, 19.9).difference(niches[i]), .14, 0, TRIM)
            W.flat(shapely.box(x - .84, 14.85, x + .84, 19.75).difference(niches[i].buffer(.12)), .17, GREEN)
            W.flat(shapely.box(x - .72, 15.0, x + .72, 19.62).difference(niches[i].buffer(.2)), .2, PINK)
            if fine:
                saint(M, W.P(x, 0, -.25)[::2], S.y + 15.3, 2.65, W.n, i + k * 3, "f")
            _panel(W, x - .98, x + .98, 21.2, 26.4, "w")
            W.flat(_tip(x, 1.15, 21.8, 25.6, .8), .075, PINK)
            _band(W, x + .98, x + 1.17, 14.7, 26.4) if i < 3 else None
        for y0, y1, kind, dots in ((20.0, 20.3, PINK, 0), (26.6, 27.1, GREEN, 1)):
            _band(W, e0, e1, y0, y1, (), kind, dots=bool(dots))
        # two storeys of paired windows
        for y in (30.4, 44.4):
            top = y + 6.0
            for s in (-1, 1):
                x = m + s * 1.95
                _bell(W, x, 1.9, y, top, 2, fine)
                W.plate(shapely.Polygon([(x - 1.6, top - 1.1), (x + 1.6, top - 1.1), (x, top + 2.9)]).difference(_tip(x, 2.3, y, top + .2, .8)), .3, 0, TRIM)
                _slopes(W, x, 1.6, top - 1.1, top + 2.9, .3, .45, .16, 5)
                if fine:
                    W.flat(shapely.Point(x, top + 1.05).buffer(.4, quad_segs=3), .33, GREEN)
                    W.flat(shapely.Point(x, top + 1.05).buffer(.24, quad_segs=2), .36, PINK)
                for e in (-1, 1):
                    W.box(x + e * 1.36 - .2, x + e * 1.36 + .2, y - .1, top - 1.1, 0, .24, TRIM)
                    _lay(W, x + e * 1.36 - .1, x + e * 1.36 + .1, y + .1, top - 1.3, .27, PINK)
                _panel(W, x - 1.56, x + 1.56, y - 1.5, y - .35, "d", 0)
            W.box(m - 3.6, m + 3.6, y - .35, y - .1, 0, .4, TRIM)
            side = [(m - 3.55, m + 3.55, y - 3, top + 1.4)]
            _row(W, e0, e1, y - 1.5, y + 2.6, side, .5, "g")
            _row(W, e0, e1, top + 1.5, top + 3.4, [(m - 3.4, m + 3.4, 0, top + 3)], .6, "p")
            for s in (-1, 0, 1):  # green over the gables
                W.flat(shapely.Polygon([(m + s * 3.9 - 1.5, top + 3.4), (m + s * 3.9 + 1.5, top + 3.4), (m + s * 3.9, top - .2)]).intersection(shapely.box(e0 + .1, 0, e1 - .1, 99)), .025, GREEN)
                W.flat(shapely.Polygon([(m + s * 3.9 - 1.0, top + 3.15), (m + s * 3.9 + 1.0, top + 3.15), (m + s * 3.9, top + .9)]).intersection(shapely.box(e0 + .2, 0, e1 - .2, 99)), .05, BLANK)
            _band(W, e0, e1, top + 3.6, top + 3.9, (), PINK)
            _band(W, e0, e1, y - 2.2, y - 1.7, (), GREEN, dots=True)
        # the great one
        _bell(W, m, 4.0, 58.4, 69.6, 3, fine)
        for r, z0, kind in ((5.1, .42, TRIM), (5.9, .3, PINK), (6.4, .22, TRIM)):
            W.plate(_tip(m, r, 58.0, 69.6 + (r - 4) * .62, .8).difference(_tip(m, 4.02, 57, 69.62, .8)), z0, 0, kind)
        W.box(m - 3.4, m + 3.4, 57.6, 58.1, 0, .6, TRIM)
        _row(W, m - 3.2, m + 3.2, 56.2, 57.5, (), 1.6, "d")
        W.plate(shapely.Polygon([(m - 3.5, 69.4), (m + 3.5, 69.4), (m, 77.0)]).difference(_tip(m, 6.0, 57, 71.0, .8)), .4, 0, TRIM)
        _slopes(W, m, 3.5, 69.4, 77.0, .4, .62, .28, 7)
        W.flat(shapely.Polygon([(m - 1.5, 72.0), (m + 1.5, 72.0), (m, 75.6)]).difference(_tip(m, 6.2, 57, 71.4, .8)), .43, PINK)
        W.plate(shapely.Point(m, 73.0).buffer(.75, quad_segs=5).difference(shapely.Point(m, 73.0).buffer(.5, quad_segs=5)), .6, .4, TRIM)
        for y0, y1, look in ((56.2, 60.6, "w"), (60.9, 65.2, "p"), (65.5, 69.2, "w"), (69.5, 73.0, "d"), (73.3, 77.0, "p")):
            _row(W, e0, e1, y0, y1, [(m - 3.55, m + 3.55, 0, 69.3), (m - 3.0, m + 3.0, 69, 73.1), (m - 1.6, m + 1.6, 73.2, 78)], .85, look)
        _band(W, e0, e1, base - 1.0, base - .3, (), GREEN, dots=True)
        for y in cuts[1:-1]:
            W.ledge(y, .55, .5)
            W.ledge(y - .62, .25, .25)
        if door:
            W.flat(shapely.box(m - .75, 1.2, m + .75, 3.7), -.9, TIMBER)
            with wearing(M, BLANK=(K.MARBLE, "#d3cabd", .8)):
                W.flat(entry[0].intersection(shapely.box(m - 2, 3.7, m + 2, 5)), -.85, BLANK)
            W.plate(shapely.box(m - 1.35, 0, m + 1.35, 5.0).difference(entry[0]).difference(shapely.box(m - .85, 0, m + .85, 1.5)), .7, 0, TRIM)
            W.plate(shapely.Polygon([(m - 1.6, 5.0), (m + 1.6, 5.0), (m, 7.8)]), .8, 0, TRIM)
            W.flat(shapely.Polygon([(m - 1.0, 5.25), (m + 1.0, 5.25), (m, 7.1)]), .83, GREEN)
            _slopes(W, m, 1.6, 5.0, 7.8, .8, 1.0, .16, 4)
            for i in range(6):  # its steps
                W.box(m - 1.5 - .1 * i, m + 1.5 + .1 * i, S.low, 1.2 - .2 * i, 0, .9 + .3 * i, TRIM)
            if fine:
                for s, h in ((-1, 5.6), (1, 5.6), (0, 8.4)):
                    saint(M, W.P(m + s * 1.55, 0, .5)[::2], S.y + h, 1.5, W.n, s + 2, "t")
    for i in (-1, 1):  # the piers
        for j in (-1, 1):
            u, v = mid + i * P, j * P
            for k in np.arange(8) * math.pi / 4:
                if i * math.cos(k) + j * math.sin(k) < -.1:
                    continue
                W = _side(M, S, u, v, a, k)
                W.plate(shapely.box(0, S.low, W.L, base), 0, 0, BLANK)
                W.box(-.2, W.L + .2, S.low, .5, 0, .5, TRIM, top=.05)
                W.box(-.1, W.L + .1, .5, 1.9, 0, .28, TRIM, top=.1)
                for y0, y1, look in ((2.7, 5.9, "w"), (9.3, 12.8, "w"), (14.6, 19.8, "p"), (21.0, 26.3, "p"), (28.4, 32.0, "w"), (32.3, 36.0, "p"), (36.3, 39.9, "w"), (42.0, 46.0, "w"), (46.3, 50.0, "p"),
                        (50.3, 54.1, "w"), (56.2, 60.6, "w"),
                                     (60.9, 65.2, "p"), (65.5, 69.2, "w"), (69.5, 73.0, "p"), (73.3, 77.0, "w")):
                    _panel(W, .1, W.L - .1, y0, y1, look)
                for y0, y1, kind, dots in ((2.1, 2.55, GREEN, 0), (6.1, 6.6, PINK, 0), (6.7, 7.1, GREEN, 1), (7.9, 8.3, GREEN, 0), (8.4, 9.0, PINK, 0), (12.95, 13.35, GREEN, 1), (20.0, 20.3, PINK, 0), (26.6, 27.1, GREEN, 1),
                                           (40.0, 40.3, PINK, 0), (54.2, 54.5, PINK, 0), (base - 1.0, base - .3, GREEN, 1)):
                    _band(W, 0, W.L, y0, y1, (), kind, dots=bool(dots))
                for y in cuts[1:-1]:
                    W.box(-.2, W.L + .2, y - .55, y, 0, .5, TRIM, top=.1)
                    W.box(-.1, W.L + .1, y - .87, y - .62, 0, .25, TRIM)
    # the gallery on consoles, eight-sided over each pier
    ring = _around(mid, P, a)
    q = np.array([S.w(*p) for p in ring])
    mv = o.mitre(q, True)
    for p, r, mp in zip(ring, ring[1:] + ring[:1], range(len(ring))):
        W = Wall(M, S, p, r)
        e = lambda i, s: float(mv[i % len(ring)] @ W.d) * s
        _gallery(W, base, z=0, out=1.55, step=.82, e0=e(mp, -1), e1=e(mp + 1, 1), parapet=.6)
        W.plate(shapely.box(0, base - .2, W.L, base + 2.0), 0, 0, BLANK)
    top = base + 2.55
    out = q + mv * 1.62
    for (A, B), (C, D) in zip(zip(out, np.roll(out, -1, 0)), zip(q, np.roll(q, -1, 0))):  # over it a frieze in green and white, and the parapet that people lean on
        L = float(np.hypot(*(B - A)))
        n = (B - A) / L
        f = o.out(n)
        Y = lambda h: S.y + top + h
        at = lambda x, h, z: (A[0] + n[0] * x + f[0] * z, Y(h), A[1] + n[1] * x + f[1] * z)
        for x0, x1, h0, h1, z, kind in ((0, L, 0, .5, 0, PINK), (0, L, .5, .7, .12, TRIM), (0, L, .7, 1.9, 0, BLANK), (.1, L - .1, .85, 1.75, .025, GREEN), (0, L, 1.9, 2.15, .22, TRIM), (0, L, 2.15, 3.4,
                0, TRIM), (0, L, 3.4, 3.6, .12, TRIM)):
            quad(M, [at(x0, h0, z), at(x1, h0, z), at(x1, h1, z), at(x0, h1, z)], (f[0], 0, f[1]), kind)
            if z > .1:
                for h, up in ((h0, -1), (h1, 1)):
                    quad(M, [at(x0, h, z), at(x1, h, z), at(x1, h, -.3), at(x0, h, -.3)], (0, up, 0), kind)
        quad(M, [at(0, 2.2, -.3), at(L, 2.2, -.3), at(L, 3.6, -.3), at(0, 3.6, -.3)], (-f[0], 0, -f[1]), TRIM)
        for i in range(m := max(1, round(L / 1.25))) if fine else ():
            x = L * (i + .5) / m
            for h, r, k, z, kind in ((1.3, .4, 8, .05, BLANK), (1.3, .2, 4, .075, PINK), (2.78, .3, 6, .025, GREEN)):
                t = [(x + r * math.cos(b), h + r * math.sin(b)) for b in np.arange(k) * 2 * math.pi / k]
                quad(M, [at(*b, z) for b in t], (f[0], 0, f[1]), kind)
    M.level([tuple(p) for p in out], S.y + top + 2.2, LEVEL)
    c = S.w(mid, 0)
    o.tent(M, [S.w(mid + i * 6.6, j * 6.6) for i, j in ((-1, -1), (-1, 1), (1, 1), (1, -1))], S.y + top + 2.6, (c[0], S.y + top + 5.0, c[1]), PITCHED, .3)
    o.lathe(M, c, [(.35, S.y + top + 4.6), (.3, S.y + top + 5.4), (.1, S.y + top + 5.5), (.07, S.y + top + 17), (0, S.y + top + 17.2)], 6, IRON)


def _side4(M, S, u, a, k) -> Wall:
    m, d = (u + a * math.cos(k), a * math.sin(k)), (math.sin(k), -math.cos(k))
    return Wall(M, S, (m[0] - d[0] * a, m[1] - d[1] * a), (m[0] + d[0] * a, m[1] + d[1] * a))


def _around(mid, P, a) -> list:
    """The outline of a square with an eight-sided pier at each corner, left to right seen from outside."""
    H, half = 6.45, a * T8
    quarter = [(H, P - a), (P + a, P - half), (P + a, P + half), (P + half, P + a), (P - half, P + a), (P - a, H)]
    pts = []
    for t in range(4):
        c, s = round(math.cos(t * math.pi / 2)), round(math.sin(t * math.pi / 2))
        pts += [(mid + x * c - y * s, x * s + y * c) for x, y in quarter]
    return pts[::-1]


def _bell(W: Wall, x, w, y0, y1, many, fine) -> None:
    """An open window of a bell chamber: dark inside, slender shafts, small pointed arches on them and a rose between their heads."""
    g = _tip(x, w, y0, y1, .8)
    W.flat(g, -.98, GLASS)
    head = y1 - w * .8
    one = w / many
    holes = [cusped(x - w / 2 + one * (i + .5), one / 2 - .09, y0 - .1, head + one * (.55 if many == 2 or i != 1 else .75)) for i in range(many)]
    holes += [foils(x + e * w * .2, head + w * .42, w * .11, 4, 0, 2) for e in ((0,) if many == 2 else (-1, 1))] + ([foils(x, y1 - w * .2, w * .09, 4, 0, 2)] if many > 2 else [])
    if fine:
        W.plate(g.difference(shapely.union_all(holes)), -.35, -.6, TRIM)
        for i in range(1, many):
            c = W.P(x - w / 2 + one * i, 0, -.45)[::2]
            Y = W.S.y
            o.lathe(W.M, c, [(.2, Y + y0), (.13, Y + y0 + .2), (.12, Y + head - .5), (.22, Y + head - .2), (.22, Y + head)], 8, TRIM)
        W.box(x - w / 2, x + w / 2, y0, y0 + .9, -.5, -.3, TRIM)
    else:
        for i in range(1, many):
            W.box(x - w / 2 + one * i - .12, x - w / 2 + one * i + .12, y0, y1 - w * .4, -.6, -.35, TRIM)


# ------------------------------------------------------------------------------------------------ the baptistery

def _baptistery(M, S, fine) -> None:
    """Eight sides, each of three arches on half columns, corner piers in stripes; an attic of fluted strips, a pyramid of white slabs with a lantern, three doors of bronze, and to the west a square choir."""
    R, one, two, three = 16.7, 8.0, 20.4, 26.6
    mid = 16.9
    for i in range(8):
        k = math.pi - i * math.pi / 4  # 0: the east front, that looks at the cathedral
        W = _side(M, S, mid, 0, R, k)
        m, L = W.L / 2, W.L
        west, door = i == 4, i in (0, 2, 6)
        w3, half = 3.9, 5.85  # an arch's breadth, and how far the three reach
        e0, e1 = m - half, m + half
        heads = [(m - w3, w3 - .35, 17.0), (m, w3 - .1, 17.6), (m + w3, w3 - .35, 17.0)]
        light = [(x, 1.25 if j == 1 else .95, 11.7, 13.9 if j == 1 else 14.1) for j, (x, _, _) in enumerate(heads)]
        holes = [shapely.box(x - w / 2, a, x + w / 2, b).union(shapely.Point(x, b).buffer(w / 2 if j == 1 else .01, quad_segs=6)) for j, (x, w, a, b) in enumerate(light)] + ([shapely.box(m - 1.9, 0, m + 1.9, 6.7)] if door else [])
        W.plate(shapely.box(0, S.low, L, two).difference(shapely.union_all(holes)), 0, -1.0, BLANK)
        W.box(-.373, L + .373, S.low, .35, 0, .9, TRIM)
        W.box(-.248, L + .248, .35, .7, 0, .6, TRIM)
        gate = [(m - 2.6, m + 2.6, 0, 7.9)] if door else []
        # the corners, white and green in turn
        for x0, x1 in ((-.207, e0 - .12), (e1 + .12, L + .207)):
            W.box(x0, x1, .7, two - 2.4, 0, .5, BLANK)
            for y in np.arange(1.1, two - 3.2, 1.06):
                _lay(W, x0, x1, y, y + .5, .53, GREEN)
                x = x0 if x0 > 1 else x1
                n_ = W.d * (-1 if x0 > 1 else 1)
                quad(M, [tuple(np.array(W.P(x, h, z)) + np.array([n_[0], 0, n_[1]]) * .025) for h, z in ((y, 0), (y, .5), (y + .5, .5), (y + .5, 0))], (n_[0], 0, n_[1]), GREEN)
            W.box(x0 - .1, x1 + .1, two - 2.75, two - 2.4, 0, .62, TRIM)
        # below: slabs between flat columns of green
        for j in (-1, 0, 1):
            x0, x1 = m + j * w3 - w3 / 2 + .3, m + j * w3 + w3 / 2 - .3
            for a, b, n in ((1.0, 4.6, 2), (4.9, 6.7, 3)):
                for q in range(n):
                    if not (door and j == 0):
                        s = (x1 - x0) / n
                        _panel(W, x0 + s * q + .04, x0 + s * (q + 1) - .04, a, b, "w")
        for j in (-1.5, -.5, .5, 1.5):
            c = W.P(m + j * w3 * (.985 if abs(j) > 1 else 1), 0, .18)[::2]
            if door and abs(j) < 1:
                continue
            with wearing(M, TRIM=M.wear[GREEN]):
                o.column(M, c, S.y + .7, S.y + 6.95, .27, "corinthian", tuple(W.d), fine=fine, sides=10 if fine else 6, leaves=False)
        W.box(-.228, L + .228, 6.95, 7.35, 0, .55, TRIM)
        _lay(W, -.238, L + .238, 7.02, 7.28, .575, GREEN)
        W.box(-.35, L + .35, 7.55, one, 0, .85, TRIM, top=.1)
        W.box(-.186, L + .186, 7.35, 7.55, 0, .45, TRIM)
        # the arches
        for j, (x, w, top) in enumerate(heads):
            spring = top - w / 2
            A = lambda r: shapely.union_all([shapely.box(x - r, one, x + r, spring), shapely.Point(x, spring).buffer(r, quad_segs=9 if fine else 4)])
            W.plate(A(w / 2 + .12).difference(A(w / 2 - .22)).intersection(shapely.box(x - 9, spring, x + 9, 30)), .34, 0, TRIM)
            W.plate(A(w / 2 + .5).difference(A(w / 2 + .12)).intersection(shapely.box(x - w3 / 2, spring, x + w3 / 2, 30)), .28, 0, GREEN)
            W.flat(A(w / 2 - .22).difference(A(w / 2 - .42)).intersection(shapely.box(x - 9, spring, x + 9, 30)), .03, GREEN)
            r = w / 2 - .42
            n = 3  # low arches on a green line
            for q in range(n):
                s = 2 * r / n
                _panel(W, x - r + s * q + .03, x - r + s * (q + 1) - .03, one + .25, one + 2.75, "h")
            _band(W, x - r, x + r, one + 2.95, one + 3.13)
            clear = [(x - 1.0, x + 1.0, 11.2, 15.8)]
            for a, b in ((11.35, 13.1), (13.2, 15.1)):
                for s in (-1, 1):
                    _panel(W, *sorted((x + s * 1.02, x + s * (r + .05))), a, b, "w")
            for s in (-1, 1):  # what is left under the arch
                g = A(r - .1).intersection(shapely.box(*sorted((x + s * .12, x + s * 3))[:1], 15.2, sorted((x + s * .12, x + s * 3))[1], top)).difference(shapely.box(x - .95, 14, x + .95, 15.9))
                W.flat(g.buffer(.07, join_style="mitre"), .025, GREEN)
                W.flat(g.buffer(-.03, join_style="mitre"), .05, BLANK)
            _aedicule(W, *light[j], j == 1, fine)
        for j in (-1.5, -.5, .5, 1.5):
            c = W.P(m + j * w3 * (.985 if abs(j) > 1 else 1), 0, .2)[::2]
            o.column(M, c, S.y + one, S.y + 15.35, .25, "corinthian", tuple(W.d), fine=fine, sides=10 if fine else 6, leaves=door)
        for x in ([m - 1.5 * w3 - .2, m - .5 * w3, m + .5 * w3, m + 1.5 * w3 + .2]):  # three-cornered pieces between the arches
            g = shapely.Polygon([(x - 1.15, 18.0), (x + 1.15, 18.0), (x, 16.6)]).intersection(shapely.box(e0 - .1, 0, e1 + .1, 30))
            W.flat(g, .025, GREEN)
            W.flat(g.buffer(-.16, join_style="mitre"), .05, BLANK)
        for a, b in ((18.15, 18.4), (18.75, 19.0)):
            _band(W, 0, L, a, b)
        W.box(-.1, L + .1, 19.35, 19.7, 0, .35, TRIM)
        W.box(-.45, L + .45, 19.7, two, 0, 1.05, TRIM, top=.15)
        if fine:
            for x in np.arange(.2, L, .5):
                W.box(x - .11, x + .11, 19.42, 19.7, .3, .58, TRIM)
        # the attic, a little further back
        V = _side(M, S, mid, 0, R - .35, k)
        V.plate(shapely.box(0, two - .3, V.L, three), 0, 0, BLANK)
        m = V.L / 2
        for x in (.45, m - 2.2, m + 2.2, V.L - .45):
            o.pilaster(M, V.a, V.d, x, .62, S.y + two + .15, S.y + 25.2, .16, rich=False)
        for j in (-1, 0, 1):
            x0, x1 = m + j * 4.25 - 1.68, m + j * 4.25 + 1.68
            _panel(V, x0, x1, two + .45, 24.95, "w")
            for q in range(3):
                s = (x1 - x0 - .6) / 3
                _panel(V, x0 + .3 + s * q + .03, x0 + .3 + s * (q + 1) - .03, two + .75, 24.65, "w", .05)
            _lay(V, m + j * 4.25 - .14, m + j * 4.25 + .14, two + 1.4, two + 2.0, .13, IRON)
        _band(V, 0, V.L, 25.35, 25.85, (), GREEN, dots=True)
        V.box(-.1, V.L + .1, 25.9, 26.2, 0, .35, TRIM)
        V.box(-.35, V.L + .35, 26.2, three, 0, .85, TRIM, top=.05)
        V.box(-.1, V.L + .1, three, three + .75, -.3, .3, TRIM)
        _band(V, 0, V.L, three + .12, three + .62, (), GREEN, .3, True)
        if door:
            _bronze(W, W.L / 2, i == 0, fine)
        if west:
            _scarsella(M, S, mid, R, fine)
    ring = [S.w(*p) for p in _octagon(mid, 0, R - .1)]
    c = S.w(mid, 0)
    with wearing(M, PITCHED=(K.MARBLE, "#dedbd4", 1.2)):
        o.tent(M, ring, S.y + three + .72, (c[0], S.y + 37.6, c[1]), PITCHED)
        for p in ring:
            M.bar((p[0], S.y + three + .75, p[1]), (c[0], S.y + 37.65, c[1]), .3, .16, K.HEWN, TRIM)
    _hat(M, S, c, fine)


def _hat(M, S, c, fine) -> None:
    """The lantern of 1150: eight smooth columns with glass between, a steep cap, a gilt ball and a cross."""
    y, k8 = S.y, math.atan2(S.e[1], S.e[0]) + math.pi / 8
    o.lathe(M, c, [(3.0, y + 35.2), (3.0, y + 36.3), (2.8, y + 36.5), (1, y + 36.5)], 8, TRIM, k8, crease=.3)
    o.lathe(M, c, [(1.75, y + 36.4), (1.75, y + 39.6)], 8, GLASS, k8)
    for i in range(8):
        t = k8 + i * math.pi / 4
        o.column(M, (c[0] + 2.0 * math.cos(t), c[1] + 2.0 * math.sin(t)), y + 36.4, y + 39.6, .24, "corinthian", (math.sin(t), -math.cos(t)), fine=fine, sides=9 if fine else 5, leaves=False)
    o.lathe(M, c, [(1.8, y + 39.6), (2.35, y + 39.6), (2.35, y + 40.0), (2.75, y + 40.35), (2.75, y + 40.7), (2.3, y + 40.75)], 8, TRIM, k8, crease=.3)
    o.lathe(M, c, [(2.4, y + 40.7), (1.5, y + 41.9), (.7, y + 43.4), (.25, y + 44.4)], 8, TRIM, k8, crease=.3)
    o.lathe(M, c, [(.7 * math.sin(t), y + 45.0 - .7 * math.cos(t)) for t in np.linspace(.2, math.pi, 8)], 14, GILT, crease=3)
    o.cross(M, c, y + 45.6, 1.7, (math.sin(k8 - math.pi / 8), -math.cos(k8 - math.pi / 8)), ball=False)


def _aedicule(W: Wall, x, w, a, b, round_, fine) -> None:
    """A small window in a house of its own: two flat columns and a gable, or in the middle of a side a round head."""
    W.flat(shapely.box(x - w / 2, a, x + w / 2, b).union(shapely.Point(x, b).buffer(w / 2 if round_ else .01, quad_segs=6)), -.95, GLASS)
    for s in (-1, 1):
        W.box(x + s * (w / 2 + .17) - .17, x + s * (w / 2 + .17) + .17, a - .1, b + .1, 0, .3, TRIM)
    W.box(x - w / 2 - .5, x + w / 2 + .5, a - .4, a - .1, 0, .42, TRIM)
    if round_:
        C = lambda q: shapely.Point(x, b).buffer(q, quad_segs=6).intersection(shapely.box(x - 3, b + .1, x + 3, b + 3))
        W.plate(C(w / 2 + .36).difference(C(w / 2)), .3, 0, TRIM)
        W.flat(C(w / 2 + .22).difference(C(w / 2 + .12)), .33, GREEN)
        return
    W.box(x - w / 2 - .5, x + w / 2 + .5, b + .1, b + .45, 0, .45, TRIM)
    W.plate(shapely.Polygon([(x - w / 2 - .55, b + .45), (x + w / 2 + .55, b + .45), (x, b + 1.2)]), .45, 0, TRIM)
    if fine:
        W.flat(shapely.Polygon([(x - w / 2 - .1, b + .55), (x + w / 2 + .1, b + .55), (x, b + 1.0)]), .475, GREEN)


def _bronze(W: Wall, x, gilt, fine) -> None:
    """A door of bronze: the eastern one, all gilt, has ten pictures, five to a leaf; the others twenty-eight. Two columns stand before it, three figures over it."""
    M, S = W.M, W.S
    dark = (K.METAL, "#4a4636", 0)
    gold = (K.GOLD, "#c8953a", 0) if gilt else (K.METAL, "#8a7445", 0)
    with wearing(M, TIMBER=dark, IRON=gold):
        W.flat(shapely.box(x - 1.9, 0, x + 1.9, 6.7), -.9, TIMBER)
        for s in (-1, 1):
            W.box(x + s * 1.68 - .22, x + s * 1.68 + .22, 0, 6.7, -.9, .1, TIMBER)
            n, m = (5, 1) if gilt else (7, 2)
            for i in range(n):
                y0, y1 = .75 + 5.35 * i / n, .75 + 5.35 * (i + 1) / n - (.16 if gilt else .1)
                for j in range(m):
                    c, h = x + s * (.74 if m == 1 else .4 + .7 * j), .46 if m == 1 else .27
                    W.box(c - h, c + h, y0, y1, -.9, -.82, IRON)
                    if fine:
                        if gilt:  # a crowd in low relief
                            for q in range(6):
                                p = c - h * .8 + 1.6 * h * (q + .5) / 6
                                W.box(p - .05, p + .05, y0 + .08, y0 + .42 + .2 * ((q * 7 + i) % 3) / 2, -.82, -.77, IRON)
                        else:
                            W.plate(foils(c, (y0 + y1) / 2, .25, 4, 0, 2).difference(foils(c, (y0 + y1) / 2, .19, 4, 0, 2)), -.76, -.82, TIMBER)
                if gilt and fine:
                    W.box(x + s * 1.35 - .07, x + s * 1.35 + .07, y0, y1, -.9, -.83, IRON)
                    W.box(x + s * .13 - .06, x + s * .13 + .06, y0, y1, -.9, -.83, IRON)
        W.box(x - 1.9, x + 1.9, 6.15, 6.7, -.9, .1, TIMBER)
    for s in (-1, 1):
        c = W.P(x + s * 2.25, 0, .38)[::2]
        o.column(M, c, S.y + .7, S.y + 6.95, .32, "corinthian", tuple(W.d), fine=fine, sides=12 if fine else 6)
    W.box(x - 2.9, x + 2.9, 7.3, 8.05, 0, 1.15, TRIM, top=.1)
    with wearing(M, TRIM=(K.STONE, "#d9d2c4", WHOLE) if gilt else (K.METAL, "#56604f", 0)):
        for s in (-1, 0, 1):
            c = W.P(x + s * 1.25, 0, .65)[::2]
            M.box(c, W.d, (.42, .32), S.y + 8.0, S.y + 8.3, TRIM)
            saint(M, c, S.y + 8.3, 2.55, W.n + W.d * s * .4, s + 3, "n" if fine else "t")


def _scarsella(M, S, mid, R, fine) -> None:
    """The square choir behind the altar, with a low gabled roof."""
    a, b, h, top = mid + R - .5, 37.6, 6.5, 13.2
    for p, q, end in (((b, h), (b, -h), 1), ((a, h), (b, h), 0), ((b, -h), (a, -h), 0)):
        W = Wall(M, S, p, q)
        L = W.L
        W.plate(shapely.box(0, S.low, L, top), 0, 0, BLANK)
        if end:
            W.plate(shapely.Polygon([(-.5, top), (L + .5, top), (L / 2, top + 2.1)]), .05, 0, BLANK)
            W.flat(shapely.Polygon([(1.2, top + .3), (L - 1.2, top + .3), (L / 2, top + 1.7)]), .08, GREEN)
            W.flat(shapely.Polygon([(2.1, top + .45), (L - 2.1, top + .45), (L / 2, top + 1.5)]), .11, BLANK)
        W.box(0, L, S.low, .7, 0, .6, TRIM, top=.1)
        wide = 1.15
        for x0, x1 in ((0, wide), (L - wide, L)):
            W.box(x0, x1, .7, 11.6, 0, .3, BLANK)
            for y in np.arange(1.1, 11.2, 1.06):
                _lay(W, x0, x1, y, y + .5, .33, GREEN)
        n = 3 if end else 1
        s = (L - 2 * wide) / n
        for i in range(n):
            x = wide + s * (i + .5)
            r = s / 2 - .15
            spring = 11.9 - r
            C = lambda q: shapely.Point(x, spring).buffer(q, quad_segs=7).intersection(shapely.box(x - 9, spring, x + 9, 30))
            W.plate(C(r).difference(C(r - .3)), .3, 0, TRIM)
            W.flat(C(r - .3), .025, GREEN)
            W.flat(C(r - .5), .05, BLANK)
            _loz(W, x, spring + r * .36, r * .3, r * .3, .075, GREEN)
            for y0, y1 in ((1.0, 4.6), (4.9, spring - .2)):
                _row(W, x - r, x + r, y0, y1, (), 1.3, "w")
        _band(W, 0, L, 12.0, 12.4, (), GREEN, dots=True)
        W.box(-.4, L + .4, 12.6, top, 0, .7, TRIM, top=.1)
    with wearing(M, PITCHED=(K.MARBLE, "#d6d2c8", 1.0)):
        for s in (1, -1):
            _slope(M, S, [((a - .6, s * (h + .75)), top - .05), ((b + .75, s * (h + .75)), top - .05), ((b + .75, 0), top + 2.3), ((a - .6, 0), top + 2.3)])


def raise_(M, S, fine: bool) -> None:
    {"Florence Cathedral": _cathedral, "Giotto's Campanile": _campanile, "Florence Baptistery": _baptistery}[S.style["name"]](M, S, fine)

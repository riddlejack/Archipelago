"""Budapest's Parliament along the Danube, and two of Berlin: the Brandenburg Gate with its lodges, and the Reichstag under its dome of steel and glass.
Plans are the map's, evened out about their axes; heights are the published ones, shared out as photographs show them."""

from __future__ import annotations

import dataclasses
import math
from types import SimpleNamespace

import numpy as np
import shapely
import shapely.affinity

from .. import kit as K
from .. import ornament as o
from ..buildings import triangles
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, WHOLE, _flyer, _slope, foils, lancet, leaf, pinnacle, quad, rib, round_, saint, wearing
from .rome import _horse, _wings
from .washington import Wall, _bays, _beam, _column, _flat_column, _gable, _loop, _path, _rail, _stair, _walls, _window

PARLIAMENT, GATE, REICHSTAG = "Hungarian Parliament Building", "Brandenburg Gate", "Reichstag"
ROWS = [
    dict(name=PARLIAMENT, at=(47.5071, 19.0457), front=(47.507130, 19.045135), way=96.4, level=(47.50700, 19.04683)),
    dict(name=GATE, at=(52.51627, 13.37770), front=(52.516281, 13.377796), way=263.4,
         gone=[(52.516058, 13.377958), (52.516052, 13.377746), (52.516497, 13.377664), (52.516514, 13.377875)]),
    dict(name=REICHSTAG, at=(52.5186, 13.3762), front=(52.518597, 13.375335), way=90.33),
]
TAU = 2 * math.pi


def wear(which: str) -> dict:
    wall, trim, size, floor, roof = {
        PARLIAMENT: ("#e0dace", "#e8e3d8", .55, "#8d8780", "#7f3a31"),
        GATE: ("#c6b799", "#cabc9f", .9, "#b3a88f", "#9a9482"),
        REICHSTAG: ("#aa9e88", "#b0a58f", .8, "#8f8a80", "#7f8a86"),
    }[which]
    return {BLANK: (K.STONE, wall, size), TRIM: (K.STONE, trim, WHOLE), GLASS: (K.PANE, "#23282b", 0), PITCHED: (K.SLATE if which == PARLIAMENT else K.METAL, roof, .35 if which == PARLIAMENT else 0),
            LEVEL: (K.PLASTER if which == PARLIAMENT else K.STONE, floor, 0 if which == PARLIAMENT else 1.0),
            SHEET: (K.PLASTER, "#3a403c" if which == PARLIAMENT else "#6f9c88", 0), TIMBER: (K.WOOD, "#4a3022", .3), IRON: (K.METAL, "#23282a", 0), GILT: (K.GOLD, "#c9a24a", 0)}


# ------------------------------------------------------------------------------------------------ plans

HEART = 38.0  # how far the dome's middle lies behind the river front
WINGS = 23.0, 22.5  # the long wings' river side and square side, from the dome's middle
COURTS = [(-9.3, 81.0, 9.4, 113.8), (6.3, 17.4, 15.1, 41.5), (-14.5, 17.4, -5.7, 41.5), (27.5, 8.5, 60.6, 20.0)]
HALL = 26.0, 102.7, 126.5  # along the river: where the middle block ends, and the end pavilions begin and end


def _sides(boxes):
    return [shapely.box(u0, min(s * v0, s * v1), u1, max(s * v0, s * v1)) for u0, v0, u1, v1 in boxes for s in (-1, 1)]


def _house(terrace=False):
    """The Parliament on the ground, about its dome."""
    a, b, c = HALL
    g = [shapely.box(-WINGS[0], -b, WINGS[1], b), shapely.box(-37.4, -a, 0, a), shapely.box(0, -32.2, 61, 32.2), shapely.box(60.2, -38.7, 75.7, 38.7), shapely.box(75, -14.4, 81.2, 14.4),
         shapely.box(20, -36, 27, 36), *_sides([(-32.6, b, 32.2, c), (-7.4, c - 1, 7.4, 132.7)])]
    if terrace:
        g += _sides([(-37, 18, 0, 110), (-38, 18, 0, 27)]) + [shapely.box(80, -10, 91, 10)]
    return shapely.union_all(g)


def _reichstag(out=0.0):
    g = [shapely.box(9, -65, 95.2, 65), shapely.box(6.8, -19.4, 12, 19.4), shapely.box(43.2, -66.2, 61.1, 66.2), shapely.box(94, -19.5, 96, 19.5), shapely.box(94, -14.2, 104, 14.2)]
    g += _sides([(8, 48.1, 26, 66), (5.2, 51, 25, 63.1), (10.8, 50, 23.1, 68.7), (78.3, 48.1, 96.4, 66), (81.1, 50, 93.4, 68.7), (80, 51, 99.1, 63.1)])
    return shapely.union_all(g).buffer(out, join_style="mitre")


def ground(which: str) -> list:
    if which == PARLIAMENT:
        return _loop(shapely.affinity.translate(_house(True), HEART, 0).simplify(.01))
    if which == GATE:
        return _loop(shapely.union_all([shapely.box(0, -33, 12.9, 33), *_sides([(-17, 19.4, 2, 31.8)])]))
    return _loop(shapely.union_all([_reichstag(), shapely.box(-14, -19, 9, 19)]))


# ------------------------------------------------------------------------------------------------ tools

def _deck(M, S, g, y, kind=LEVEL, up=True) -> None:
    """A flat roof or a ceiling over a plan that may have holes."""
    for q in shapely.get_parts(g):
        if q.geom_type == "Polygon":
            for t in triangles(shapely.geometry.polygon.orient(q, 1.0)):
                quad(M, [(*S.w(*p)[:1], S.y + y, S.w(*p)[1]) for p in t], (0, 1 if up else -1, 0), kind)


def _around(M, S, u, v, r, n, turn=0.0) -> list:
    """The sides of a tower of n corners, as walls that look outward."""
    P = [(u + r * math.cos(t), v + r * math.sin(t)) for t in turn - np.arange(n + 1) * TAU / n]
    out = []
    for p, q in zip(P, P[1:]):
        W = Wall(M, S, p, q)
        if W.n @ (np.array(S.w((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) - S.w(u, v)) < 0:
            W = Wall(M, S, q, p)
        out.append(W)
    return out


def _head(M, x, w, y0, y1, n=6):
    """A pointed opening, plainer for one seen from far off."""
    return lancet(x, w, y0, y1, n if M.fine else 3)


def _fine_work(M):
    """Small work is not hewn but painted: soot.py is to look for ledges on the walls, not on every little gable."""
    return wearing(M, TRIM=(K.PLASTER, M.wear[TRIM][1], 0), BLANK=(K.PLASTER, M.wear[BLANK][1], 0))


def _spike(M, S, c, d, w, y, h, fine, leaves=0) -> None:
    """A pinnacle at a spot of the ground, its sides along d: a shaft, a little gable to every side, a spike and a bud."""
    c, d = (float(c[0]), float(c[1])), np.array(d, float)
    with _fine_work(M):
        if fine and leaves:
            return pinnacle(M, SimpleNamespace(w=lambda a, b: c, y=S.y, e=d), 0, 0, w, y, h, leaves=leaves)
        y0, y1, y2 = S.y + y, S.y + y + h * .4, S.y + y + h
        M.box(c, d, (w / 2, w / 2), y0, y1, BLANK)
        for a in range(4) if fine else ():
            f = d * (1, 0, -1, 0)[a] + np.array([-d[1], d[0]]) * (0, 1, 0, -1)[a]
            t = np.array([-f[1], f[0]])
            q = np.array(c) + f * w * .56
            A, B, T = q - t * w * .56, q + t * w * .56, (q[0], y1 + w * .95, q[1])
            quad(M, [(A[0], y1 - .08, A[1]), (B[0], y1 - .08, B[1]), T], (f[0], 0, f[1]), TRIM)
            for k, m in ((A, -1), (B, 1)):
                quad(M, [(k[0], y1 - .08, k[1]), T, (c[0], y1 + w * .95, c[1])], (t[0] * m, .6, t[1] * m), TRIM)
        o.tent(M, o.square(c, d, w * .42), y1, (c[0], y2 - w * .3, c[1]), BLANK)
        if fine:
            o.lathe(M, c, [(.02, y2 - w * .75), (w * .24, y2 - w * .5), (w * .1, y2 - w * .25), (0, y2)], 5, TRIM, crease=2)


def _peak(W: Wall, x, half, y, rise, z0, z1, fine) -> None:
    """A steep gable of stone with a trefoil sunk in it and a bud on its tip; seen from behind as well."""
    M = W.M
    g = shapely.Polygon([(x - half, y), (x + half, y), (x, y + rise)])
    with _fine_work(M):
        quad(M, [W.P(x - half, y, z0), W.P(x + half, y, z0), W.P(x, y + rise, z0)], tuple(-v for v in W.face), BLANK)
        if not fine:
            return W.plate(g, z1, z0, BLANK)
        inner = g.buffer(-min(.3, half * .16), join_style="mitre")
        W.plate(g.difference(inner), z1, z0, TRIM)
        eye = foils(x, y + rise * .32, min(half * .36, rise * .2), 3, math.pi / 2, 2)
        W.plate(inner.difference(eye), z1 - .12, z1 - .3, BLANK)
        W.flat(eye, z1 - .28, GLASS)
        c, t, k = W.P(x, 0, (z0 + z1) / 2)[::2], W.S.y + y + rise, max(.5, half * .34)
        o.lathe(M, c, [(k * .2, t - k * .4), (k * .14, t + k * .3), (k * .42, t + k * .55), (k * .12, t + k * .85), (0, t + k * 1.4)], 5, TRIM, crease=2)


def _bars(x, w, a, b, many):
    """The stone in a window: slim lights, and over them a round one of four leaves."""
    whole, t = lancet(x, w, a, b, 6), .11
    one, head = w / many, b - min(w * .95, (b - a) * .8)
    holes = [lancet(x - w / 2 + one * (i + .5), one - 1.6 * t, a + .1, head + one * .55 if many > 1 else b - .2, 4) for i in range(many)]
    if many > 1:
        holes.append(foils(x, head + (b - head) * .52, w * .2, 4, math.pi / 4, 2))
    return whole.difference(shapely.union_all(holes).intersection(whole.buffer(-t * .8, quad_segs=2)))


def _light(W: Wall, x, w, a, b, many, fine, deep=.6, hood=True) -> None:
    """What fills a pointed opening."""
    g = _head(W.M, x, w, a, b)
    W.flat(g, -deep + .02, GLASS)
    if fine:
        with _fine_work(W.M):
            W.plate(_bars(x, w, a, b, many), -deep + .24, -deep + .03, TRIM)
            if hood:
                W.plate(rib(g, .2).intersection(shapely.box(x - w, b - w, x + w, b + 9)), .13, 0, TRIM)


def _slits(x, w, a, b, n=3):
    """n narrow square-headed windows side by side in the breadth w."""
    s = w / n
    return shapely.union_all([shapely.box(x - w / 2 + s * (i + .14), a, x - w / 2 + s * (i + .86), b) for i in range(n)])


def _tiny(W: Wall, x0, x1, y0, y1, fine, step=.8, proud=.16) -> None:
    """A band of small blind arches under a ledge."""
    n = max(1, round((x1 - x0) / step))
    s = (x1 - x0) / n
    if not fine:
        return
    for i in range(0, n, 10):
        k = min(10, n - i)
        with _fine_work(W.M):
            W.plate(shapely.box(x0 + s * i, y0, x0 + s * (i + k), y1).difference(shapely.union_all([lancet(x0 + s * (i + j + .5), s * .66, y0 + .12, y1 - .14, 3) for j in range(k)])), proud, 0, TRIM)


def _hip(M, S, u0, u1, v0, v1, y0, y1, cut, kind=PITCHED, top=LEVEL) -> None:
    """A steep roof with a flat top, `cut` metres in from its eaves."""
    a, b = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], [(u0 + cut, v0 + cut), (u1 - cut, v0 + cut), (u1 - cut, v1 - cut), (u0 + cut, v1 - cut)]
    for i, n in enumerate(((0, -1), (1, 0), (0, 1), (-1, 0))):
        j = (i + 1) % 4
        w = S.e * n[0] + np.array([-S.e[1], S.e[0]]) * n[1]
        quad(M, [(*S.w(*p)[:1], S.y + y, S.w(*p)[1]) for p, y in ((a[i], y0), (a[j], y0), (b[j], y1), (b[i], y1))], (w[0], .6, w[1]), kind)
    _deck(M, S, shapely.Polygon(b), y1, top)


def _ridged(M, S, u0, u1, v0, v1, y0, eave, top, along="u", kind=PITCHED) -> None:
    """A plain house with a gable at both ends: walls from y0 to the eaves, a roof to `top`."""
    for W in _walls(M, S, shapely.box(u0, v0, u1, v1)):
        end = (W.p[0] == W.q[0]) == (along == "u")
        g = shapely.box(0, y0, W.L, eave)
        W.flat(g.union(shapely.Polygon([(0, eave), (W.L, eave), (W.L / 2, top)])) if end else g, 0, BLANK)
    m, k = ((v0 + v1) / 2, .3) if along == "u" else ((u0 + u1) / 2, .3)
    for s in (-1, 1):
        if along == "u":
            e = v1 + k if s > 0 else v0 - k
            _slope(M, S, [((u0 - k, e), eave - .2), ((u1 + k, e), eave - .2), ((u1 + k, m), top + .12), ((u0 - k, m), top + .12)], kind)
        else:
            e = u1 + k if s > 0 else u0 - k
            _slope(M, S, [((e, v0 - k), eave - .2), ((e, v1 + k), eave - .2), ((m, v1 + k), top + .12), ((m, v0 - k), top + .12)], kind)


# ------------------------------------------------------------------------------------------------ Budapest

LOW = -7.0  # the river's side lies lower than the square
FLOOR, BALCONY, EAVE, PARAPET = 4.4, 14.8, 23.0, 25.9  # the arcade's floor, the storey over it, the wings' top, the pavilions'


def _parliament(M, S, fine) -> None:
    S = dataclasses.replace(S, c=S.c + S.e * HEART)
    a, b, c = HALL
    holes = shapely.union_all(_sides(COURTS))
    _deck(M, S, _house().difference(holes), EAVE + .3)
    for g in shapely.get_parts(holes):
        _court(M, S, g)
    edge = [0, 5.25, 10.5, 15.75, 21.0, 26.25, 33.55, 38.67, 43.78, 48.9, 56.5, 61.55, 66.6, 71.65, b - a]
    for s in (-1, 1):
        p, q = ((-WINGS[0], s * v) for v in ((a, b) if s > 0 else (b, a)))
        L = b - a
        _wing(M, S, p, q, [L - e for e in edge[::-1]] if s > 0 else edge, True, fine)
        p, q = ((WINGS[1], s * v) for v in ((b, a) if s > 0 else (a, b)))
        e2 = [e for e in edge if e < L - 9]
        _wing(M, S, p, q, e2 if s > 0 else [L - e for e in e2[::-1]], False, fine)
        p, q = ((27, 32.2), (60.2, 32.2)) if s > 0 else ((60.2, -32.2), (27, -32.2))
        _wing(M, S, p, q, list(np.linspace(0, 33.2, 7)), False, fine)
        _pavilion(M, S, s, fine)
        _chamber(M, S, s, fine)
        _river_tower(M, S, s * 22.0, fine)
        _shoulder(M, S, s, fine)
        _terrace(M, S, s, fine)
        _turret(M, S, 23.9, s * 33.2, 2.4, LOW, 34, 41, 50, fine)
        _ridged(M, S, -5.7, 6.3, *sorted((s * 12, s * 41.5)), EAVE, 28.0, 36.5, "v")
    _ridged(M, S, 11, 61, -8.4, 8.4, EAVE, 28.5, 36.8, "u")
    _middle(M, S, fine)
    _square_side(M, S, fine)
    _drum(M, S, fine)


def _court(M, S, g) -> None:
    """The walls round a yard, that only the birds see."""
    P = _loop(g)[::-1]
    for p, q in zip(P, P[1:] + P[:1]):
        W = Wall(M, S, p, q)
        n = max(1, round(W.L / 4))
        xs = [W.L * (i + .5) / n for i in range(n)]
        W.flat(shapely.box(0, 0, W.L, EAVE + .3), 0, BLANK)
        for x in xs if M.fine else ():
            for y0, y1 in ((3, 6.5), (9, 13), (16, 20.5)):
                W.flat(shapely.box(x - .8, y0, x + .8, y1), .04, GLASS)
        W.box(0, W.L, EAVE - .1, EAVE + .5, -.02, .25, TRIM)


def _wing(M, S, p, q, edges, open_, fine) -> None:
    """A long wing: tall pointed arches below, on columns before a deep walk or with windows in them; three slim lights to a bay over that; a steep little roof to every bay, and here and there a gable."""
    W = Wall(M, S, p, q)
    x0, x1 = edges[0], edges[-1]
    low = LOW if open_ else -1.0
    if not open_:
        W.plate(shapely.box(x0, low, x1, FLOOR), 0, 0, BLANK)
        W.box(x0, x1, low, 1.6, 0, .3, TRIM, top=.15)
        W.ledge(FLOOR, .4, .3, x0, x1)
    back = 4.2
    for a, b in zip(edges, edges[1:]):
        x, w = (a + b) / 2, b - a
        great = w > 7
        half, crown = (2.1 if great else w / 2 - .42), 13.2
        arch = _head(M, x, 2 * half, FLOOR, crown)
        lights = [_head(M, x, 2.0, 16.2, 21.4)] if great else [_head(M, x + k * w * .27, w * .19, 16.4, 20.6, 4) for k in (-1, 0, 1)]
        foot = 9.0 if open_ else FLOOR
        g = shapely.box(a, foot, b, BALCONY).difference(arch)
        W.plate(g, 0, -1.0, BLANK)
        W.plate(shapely.box(a, BALCONY, b, EAVE + .4).difference(shapely.union_all(lights)), 0, -.6, BLANK)
        for k, g in enumerate(lights):
            if great:
                _light(W, x, 2.0, 16.2, 21.4, 2, fine)
            else:
                W.flat(g, -.55, GLASS)
        if fine:
            W.plate(rib(arch, .24).intersection(shapely.box(a, 9.2, b, 99)), .14, 0, TRIM)
            W.plate(arch.buffer(-.02).difference(arch.buffer(-.2, join_style="mitre")).intersection(shapely.box(a, 9.2, b, 99)), -.3, -.8, TRIM)
            for t in ((x - w * .135, x + w * .135) if not great else ()):  # shafts between the lights
                W.box(t - .10, t + .10, 16.2, 20.2, -.3, .16, TRIM)
        if not open_:
            _light(W, x, 2 * half, FLOOR, crown, 3 if great else 2, fine, 1.0, False)
        if great:
            if fine:
                _peak(W, x, 1.5, 20.6, 2.4, 0, .3, fine)
            _wing_gable(W, a, b, fine)
        else:
            _tent_roof(W, a, b, 13.0)
        for e in (a, b):
            if great:
                _strut(W, e + (.45 if e == a else -.45), low, fine)
    for e in edges:  # what stands between the bays
        near = any(abs(e - q) < .1 for a, b in zip(edges, edges[1:]) if b - a > 7 for q in (a, b))
        if open_ and not near and x0 < e < x1:
            c = W.P(e, 0, -.5)[::2]
            o.lathe(M, c, [(.62, S.y + FLOOR), (.62, S.y + FLOOR + .5), (.44, S.y + FLOOR + .7), (.42, S.y + 8.5), (.66, S.y + 9.0)], 12 if fine else 6, TRIM, crease=.5)
        elif open_:
            W.box(max(e - .5, x0), min(e + .5, x1), FLOOR - .1, 9.0, -1.0, 0, BLANK)
        if not near:
            t0, t1 = max(e - .24, x0), min(e + .24, x1)
            with _fine_work(M):
                W.box(t0, t1, 9.0 if open_ else low, EAVE + 1.0, 0, .42, TRIM)
            _spike(M, S, W.P((t0 + t1) / 2, 0, .2)[::2], W.d, .52, EAVE + 1.0, 3.6, fine)
    W.ledge(BALCONY + .1, .5, .55, x0, x1)
    W.ledge(EAVE + .1, .45, .5, x0, x1)
    if fine:
        W.box(x0, x1, BALCONY + .95, BALCONY + 1.12, .30, .48, TRIM)
    _tiny(W, x0, x1, 21.55, 22.65, fine, .75, .13)
    if fine:
        for t in np.arange(x0 + .4, x1 - .3, .55):
            W.box(t - .07, t + .07, BALCONY + .1, BALCONY + .96, .33, .45, TRIM)
    if fine:
        _rail(W, EAVE + .1, .9, x0, x1, .12, 9, False)
    if open_:
        with wearing(M, BLANK=(K.STONE, "#c9bfa9", .55)):
            W.plate(shapely.box(x0, FLOOR, x1, BALCONY).difference(shapely.union_all([_head(M, (a + b) / 2, 1.7, FLOOR + 1.2, 10.5) for a, b in zip(edges, edges[1:])])), -back, -back - .4, BLANK)
            for a, b in zip(edges, edges[1:]):
                W.flat(_head(M, (a + b) / 2, 1.7, FLOOR + 1.2, 10.5), -back - .38, GLASS)
            quad(M, [W.P(x0, 13.6, 0), W.P(x1, 13.6, 0), W.P(x1, 13.6, -back), W.P(x0, 13.6, -back)], (0, -1, 0), BLANK)
        for t, s in ((x0, 1), (x1, -1)):
            quad(M, [W.P(t, FLOOR, 0), W.P(t, FLOOR, -back), W.P(t, 14, -back), W.P(t, 14, 0)], (W.d[0] * s, 0, W.d[1] * s), BLANK)


def _strut(W: Wall, x, low, fine, foot=1.5) -> None:
    """A buttress in three steps with a sloping top to each, and a pinnacle on it."""
    W.box(x - .55, x + .55, low, 9.6, -.05, foot, BLANK, top=1.3)
    W.box(x - .45, x + .45, 8.0, 15.6, -.05, foot * .62, BLANK, top=.9)
    W.box(x - .34, x + .34, 14.0, EAVE + 1.6, -.05, .55, TRIM)
    _spike(W.M, W.S, W.P(x, 0, .22)[::2], W.d, .78, EAVE + 1.6, 6.0, fine)


def _tent_roof(W: Wall, a, b, deep, y0=EAVE + .3, y1=29.0) -> None:
    """Hipped at both ends, its ridge at right angles to the wall."""
    x, cut = (a + b) / 2, 2.3
    f, d = W.face, W.d
    P = lambda x, y, z: W.P(x, y, z)
    quad(W.M, [P(a, y0, -.35), P(b, y0, -.35), P(x, y1, -cut)], (f[0], .5, f[2]), PITCHED)
    quad(W.M, [P(a, y0, -deep), P(b, y0, -deep), P(x, y1, -deep + cut)], (-f[0], .5, -f[2]), PITCHED)
    for e, s in ((a, -1), (b, 1)):
        quad(W.M, [P(e, y0, -.35), P(e, y0, -deep), P(x, y1, -deep + cut), P(x, y1, -cut)], (d[0] * s, .6, d[1] * s), PITCHED)


def _wing_gable(W: Wall, a, b, fine) -> None:
    x, h, y1 = (a + b) / 2, (b - a) / 2 - .5, 31.4
    g = shapely.Polygon([(x - h, EAVE), (x + h, EAVE), (x, y1)])
    cut = shapely.union_all([_head(W.M, x + k * h * .27, .42, EAVE + 1.5, EAVE + 1.5 + 4.4 * (1 - abs(k) * .3), 3) for k in (-2, -1, 0, 1, 2)]) if fine else None
    W.plate(g.difference(cut) if fine else g, .1, -.5, BLANK)
    if fine:
        W.flat(cut, -.3, GLASS)
        W.plate(g.difference(g.buffer(-.32, join_style="mitre")), .32, .05, TRIM)
    quad(W.M, [W.P(x - h, EAVE, -.5), W.P(x + h, EAVE, -.5), W.P(x, y1, -.5)], (-W.face[0], 0, -W.face[2]), BLANK)
    for e, s in ((x - h, -1), (x + h, 1)):
        quad(W.M, [W.P(e, EAVE, -.4), W.P(e, EAVE, -8.4), W.P(x, y1 - .4, -8.4), W.P(x, y1 - .4, -.4)], (W.d[0] * s, .6, W.d[1] * s), PITCHED)
    quad(W.M, [W.P(x - h, EAVE, -8.4), W.P(x + h, EAVE, -8.4), W.P(x, y1 - .4, -8.4)], (-W.face[0], 0, -W.face[2]), PITCHED)
    c = W.P(x, 0, .05)[::2]
    o.lathe(W.M, c, [(.16, W.S.y + y1 - .2), (.12, W.S.y + y1 + .7), (.3, W.S.y + y1 + .9), (0, W.S.y + y1 + 1.7)], 6, TRIM, crease=1)


def _palace(M, S, p, q, n, fine, low=-1.0, top=PARAPET, ends=(True, True), door=False) -> Wall:
    """The richer walls: a storey of small lights over a high foot, square ones in threes, great traceried windows, a band of little arches, and buttresses that step back between them."""
    W = Wall(M, S, p, q)
    b = W.L / n
    w = min(b * .47, 2.4)
    for i in range(n):
        x = b * (i + .5)
        sq = _slits(x, w * 1.05, 10.7, 13.0, 3 if fine else 1)
        gate = door and abs(i - (n - 1) / 2) < 1.1
        lo = (3.2, 3.0, 9.4) if gate else (w * .62, 3.9, 8.2)
        g = shapely.box(b * i, low, b * (i + 1), top).difference(shapely.union_all([_head(M, x, *lo), sq, _head(M, x, w, 15.2, 21.6)]))
        W.plate(g, 0, -.7, BLANK)
        W.flat(sq, -.6, GLASS)
        if gate:
            W.flat(_head(M, x, *lo), -.68, TIMBER)
            W.plate(rib(_head(M, x, *lo), .45).intersection(shapely.box(x - 3, 3, x + 3, 99)), .35, 0, TRIM)
        else:
            _light(W, x, *lo, 1, fine, .6)
        _light(W, x, w, 15.2, 21.6, 2, fine, .7)
        if fine:
            W.box(x - w * .62, x + w * .62, 14.75, 15.1, 0, .3, TRIM, top=.12)
            W.box(x - w * .3 - .2, x + w * .3 + .2, low + 1.6, 2.4, 0, .02, GLASS) if low > -2 else None
    W.box(0, W.L, low, 2.9, 0, .45, BLANK, top=.35)
    for y, h, r in ((9.9, .4, .35), (14.1, .5, .45), (23.0, .45, .4), (top, .5, .6)):
        W.ledge(y, h, r)
    _tiny(W, 0, W.L, 23.2, 25.2, fine, 1.1, .18)
    if fine:
        _rail(W, top, 1.0, 0, W.L, .1, 9, False)
    for i in range(n + 1):
        if 0 < i < n or ends[0 if not i else 1]:
            x = min(max(b * i, .5), W.L - .5)
            W.box(x - .58, x + .58, low, 8.4, -.05, 2.0, BLANK, top=2.2)
            if fine:
                W.box(x - .46, x + .46, 6.0, 14.4, -.05, 1.15, BLANK, top=1.2)
            W.box(x - .33, x + .33, 13.0, top + .8, -.05, .55, TRIM)
            _spike(M, S, W.P(x, 0, .22)[::2], W.d, .74, top + .8, 4.6, fine)
            if fine:
                _spike(M, S, W.P(x, 0, 1.55)[::2], W.d, .5, 6.3, 3.4, True)
    return W


def _turret(M, S, u, v, half, y0, y1, red, tip, fine, slim=.36) -> None:
    """A square corner tower: windows in its head, a gable on each side with a pinnacle between, a steep red roof and out of it a spike of dark copper."""
    c = S.w(u, v)
    with _fine_work(M):
        for W in _walls(M, S, shapely.box(u - half, v - half, u + half, v + half)):
            if fine:
                g = _slits(half, half * 1.1, y1 - 3.4, y1 - .9)
                W.plate(shapely.box(0, y0, W.L, y1).difference(g), 0, -.4, BLANK)
                W.flat(g, -.35, GLASS)
            else:
                W.flat(shapely.box(0, y0, W.L, y1), 0, BLANK)
            W.ledge(y1 - 4.0, .35, .3)
            W.ledge(y1, .45, .45)
            _peak(W, half, half * .78, y1, half * 1.9, -.3, .25, fine)
        for s in (-1, 1):
            for t in (-1, 1):
                q = S.w(u + s * half * .97, v + t * half * .97)
                M.box(q, S.e, (.42, .42), S.y + max(y0, y1 - 9), S.y + y1 + .5, BLANK)
                _spike(M, S, q, S.e, .8, y1 + .5, half * 1.9, fine)
    r = half * .92
    o.tent(M, o.square(c, S.e, r), S.y + y1 - .1, (c[0], S.y + y1 + (red - y1) / (1 - slim), c[1]), PITCHED)
    k, R = S.y + red, r * slim + .25
    with wearing(M, SHEET=(K.PLASTER, "#46574c", 0)):
        o.lathe(M, c, [(R * 1.1, k - .2), (R * 1.35, k + .1), (R * 1.35, k + .35), (R * .8, k + .5), (R * .8, k + 1.7), (R * 1.15, k + 1.9), (R * .62, k + 2.2), (R * .26, k + (tip - red) * .55), (.05, S.y + tip)], 8, SHEET, crease=.3)
        for i in range(8 if fine else 0):
            t = i * TAU / 8
            o.lathe(M, (c[0] + R * 1.1 * math.cos(t), c[1] + R * 1.1 * math.sin(t)), [(.1, k + .3), (.08, k + 1.6), (0, k + 2.9)], 4, SHEET, crease=2)
        o.lathe(M, c, [(.05, S.y + tip - 1.3), (.2, S.y + tip - 1.1), (.05, S.y + tip - .9)], 6, SHEET, crease=2)


def _pavilion(M, S, s, fine) -> None:
    """The block that ends each wing, across the whole breadth of the house, a gabled porch in the middle of its far side."""
    a, b = HALL[1:]
    run = lambda u0, u1, v: ((u0, v), (u1, v)) if s > 0 else ((u1, -v), (u0, -v))
    back = lambda u0, u1, v: ((u1, v), (u0, v)) if s > 0 else ((u0, -v), (u1, -v))
    for e, u in ((-1, -32.6), (1, 32.2)):
        lo = LOW if e < 0 else -1.0
        p, q = (((u, a), (u, b)) if (s > 0) == (e < 0) else ((u, b), (u, a)))
        p, q = [(x, y * s) for x, y in (p, q)]
        _palace(M, S, p, q, 5, fine, lo)
        _palace(M, S, *run(*sorted((u, e * 7.4)), b), 5, fine, lo, ends=(e < 0, e > 0) if s > 0 else (e > 0, e < 0))
        _palace(M, S, *back(*sorted((u, e * 22.7)), a), 2, fine, lo, ends=(False, False))
        for v in (a + 2.7, b - 2.7):
            _turret(M, S, u - e * 2.7, s * v, 2.35, PARAPET - 1, 29.0, 34.5, 43.5, fine)
        W = Wall(M, S, *(((e * 7.4, b), (e * 7.4, b + 6.2)) if (s > 0) == (e < 0) else ((e * 7.4, s * (b + (6.2 if s > 0 else 0))), (e * 7.4, s * (b + (0 if s > 0 else 6.2))))))
        p, q = (e * 7.4, s * b), (e * 7.4, s * (b + 6.2))
        W = Wall(M, S, p, q)
        W = W if W.n @ S.e * e > 0 else Wall(M, S, q, p)
        W.plate(shapely.box(0, lo, W.L, PARAPET), 0, 0, BLANK)
        for y in (9.9, 14.1, 23.0, PARAPET):
            W.ledge(y, .45, .4)
    W = _palace(M, S, *run(-7.4, 7.4, b + 6.2), 3, fine, -2.0, door=True)
    g = shapely.Polygon([(.3, PARAPET), (W.L - .3, PARAPET), (W.L / 2, 38.0)])
    eye = shapely.union_all([foils(W.L / 2, 29.8, 1.5, 6), foils(W.L / 2, 33.4, .7, 4)])
    W.plate(g.difference(eye), 0, -.5, BLANK)
    W.flat(eye, -.4, GLASS)
    W.plate(g.difference(g.buffer(-.5, join_style="mitre")), .3, 0, TRIM)
    for x in (.5, W.L - .5):
        _spike(M, S, W.P(x, 0, .1)[::2], W.d, 1.5, PARAPET, 10, fine, 2)
    v0, v1 = sorted((s * 112, s * (b + 6.0)))
    _ridged(M, S, -7.1, 7.1, v0, v1, PARAPET - 1, PARAPET, 37.6, "v")
    v0, v1 = sorted((s * (a + .4), s * (b - .4)))
    for u0, u1 in ((-32.2, -6), (6, 31.8)):
        _hip(M, S, u0, u1, v0, v1, PARAPET - .1, 34.2, 4.2)
        _crest(M, S, u0 + 4.2, u1 - 4.2, v0 + 4.2, v1 - 4.2, 34.2, fine)


def _crest(M, S, u0, u1, v0, v1, y, fine) -> None:
    """The copper edge of a flat roof top, with a low railing."""
    with wearing(M, SHEET=(K.PLASTER, "#4f6256", 0)):
        for W in _walls(M, S, shapely.box(u0, v0, u1, v1)):
            W.box(0, W.L, y - .5, y + .25, -.3, .25, SHEET)
            if fine:
                W.box(0, W.L, y + 1.0, y + 1.06, -.12, -.06, SHEET)
                for x in np.arange(.2, W.L, 1.1):
                    W.box(x - .03, x + .03, y + .2, y + 1.0, -.12, -.06, SHEET)


def _chamber(M, S, s, fine) -> None:
    """One of the two halls where they sit: it stands high over the wings, with a tower at each corner."""
    v, half, u0 = s * 60.3, 14.6, .3
    top = 36.5
    for W in _walls(M, S, shapely.box(u0 - half, v - half, u0 + half, v + half)):
        n, a = 5, 3.4
        b = (W.L - 2 * a) / n
        xs = [a + b * (i + .5) for i in range(n)]
        holes = [_head(M, x, 2.6, 25.0, 30.6) for x in xs] + [_slits(x, 2.7, 32.6, 34.8, 3 if fine else 1) for x in xs]
        W.plate(shapely.box(0, EAVE - .2, W.L, top).difference(shapely.union_all(holes)), 0, -.6, BLANK)
        for x, g in zip(xs, holes[n:]):
            _light(W, x, 2.6, 25.0, 30.6, 2, fine)
            W.flat(g, -.5, GLASS)
            _peak(W, x, b * .40, top, 3.4, -.25, .2, fine)
        for i in range(n + 1):
            x = a + b * i
            W.box(x - .3, x + .3, EAVE, top + .6, 0, .5, TRIM)
            _spike(M, S, W.P(x, 0, .1)[::2], W.d, .7, top + .6, 4.2, fine)
        W.ledge(31.9, .4, .4)
        W.ledge(top, .5, .55)
        _tiny(W, a, W.L - a, 35.1, 36.0, fine, 1.0, .13)
    r = half - .7
    _hip(M, S, u0 - r, u0 + r, v - r, v + r, top - .1, 47.0, 5.6)
    _crest(M, S, u0 - r + 5.6, u0 + r - 5.6, v - r + 5.6, v + r - 5.6, 47.0, fine)
    for i in (-1, 1):
        for j in (-1, 1):
            _turret(M, S, u0 + i * (half - 2.2), v + j * (half - 2.2), 2.6, EAVE - .2, 39.4, 48.0, 60.0, fine)


def _middle(M, S, fine) -> None:
    """Between the two slender towers: a high foot, two rows of windows, an open hall on slim columns, and a stone gable to each of its seven bays."""
    W = Wall(M, S, (-37.4, -17.6), (-37.4, 17.6))
    n, b = 7, 35.2 / 7
    y0, y1, back = 17.4, 27.0, 3.6
    holes = []
    for i in range(n):
        x = b * (i + .5)
        low = [_head(M, x + k * .62, .95, 7.2, 10.9, 4) for k in (-1, 1)]
        g = shapely.union_all([*low, _slits(x, 2.9, 13.0, 15.3, 4 if fine else 1), shapely.box(x - 1.3, 3.0, x + 1.3, 3.9)])
        holes.append(g)
        W.flat(g, -.5, GLASS)
        if fine:
            W.plate(rib(_head(M, x, 2.5, 7.0, 11.7), .22).intersection(shapely.box(x - 2, 9.4, x + 2, 99)), .14, 0, TRIM)
        arch = _head(M, x, b - .75, y0, y1 - .5)
        W.plate(shapely.box(b * i, 22.4, b * (i + 1), 30.0).difference(arch), 0, -.8, BLANK)
        if fine:
            W.plate(rib(arch, .24).intersection(shapely.box(b * i, 22.6, b * (i + 1), 99)), .16, 0, TRIM)
        _light(SimpleWall(W, -back), x, 2.4, y0 + 1.0, 25.0, 2, fine, .3, False)
        # the gable, and the roof that runs back from it
        _peak(W, x, b * .44, 30.0, 4.6, -.35, .15, fine)
        for e, s in ((b * i, -1), (b * (i + 1), 1)):
            quad(M, [W.P(e, 30.0, -.2), W.P(e, 30.0, -13), W.P(x, 33.8, -13), W.P(x, 33.8, -.2)], (W.d[0] * s, .8, W.d[1] * s), PITCHED)
    W.plate(shapely.box(0, LOW, W.L, y0).difference(shapely.union_all(holes)), 0, -.6, BLANK)
    for i in range(n + 1):
        x = b * i
        if 0 < i < n:
            o.lathe(M, W.P(x, 0, -.4)[::2], [(.5, S.y + y0), (.5, S.y + y0 + .4), (.3, S.y + y0 + .6), (.28, S.y + 21.9), (.5, S.y + 22.4)], 10 if fine else 6, TRIM, crease=.5)
        W.box(max(x - .2, 0), min(x + .2, W.L), 22.4, 30.6, 0, .4, TRIM)
        _spike(M, S, W.P(min(max(x, .3), W.L - .3), 0, .15)[::2], W.d, .6, 30.6, 4.6, fine)
    with wearing(M, BLANK=(K.STONE, "#c9bfa9", .55)):
        W.flat(shapely.box(0, y0, W.L, y1 + .6), -back, BLANK)
        quad(M, [W.P(0, y1 + .2, 0), W.P(W.L, y1 + .2, 0), W.P(W.L, y1 + .2, -back), W.P(0, y1 + .2, -back)], (0, -1, 0), BLANK)
    quad(M, [W.P(0, y0, -.6), W.P(W.L, y0, -.6), W.P(W.L, y0, -back), W.P(0, y0, -back)], (0, 1, 0), LEVEL)
    _rail(W, y0, 1.05, 0, W.L, -.3, b, fine, .5, .5)
    for y, h, r in ((5.2, .5, .5), (12.2, .4, .3), (y0, .6, .6), (30.0, .5, .5)):
        W.ledge(y, h, r)
    _tiny(W, 0, W.L, 28.0, 29.4, fine, .9, .16)
    for v in (-17.6, 17.6):  # the block's flanks over the wings
        p, q = (-24.6, v), (-37.4, v)
        V = Wall(M, S, *((p, q) if v < 0 else (q, p)))
        V.plate(shapely.box(0, EAVE, V.L, 30.2), 0, 0, BLANK)
        V.ledge(30.2, .5, .4)
    B = Wall(M, S, (-24.4, 17.6), (-24.4, -17.6))
    B.plate(shapely.union_all([shapely.box(0, EAVE, 35.2, 30.0), *(shapely.Polygon([(b * i, 30), (b * i + b, 30), (b * i + b / 2, 33.8)]) for i in range(n))]), 0, 0, BLANK)


class SimpleWall:
    """The same wall, further back."""

    def __init__(self, W, z):
        self.W, self.z, self.M, self.S, self.d, self.n, self.face = W, z, W.M, W.S, W.d, W.n, W.face

    def flat(self, g, z, kind):
        self.W.flat(g, self.z + z + .3, kind)

    def plate(self, g, z, back, kind=BLANK):
        self.W.plate(g, self.z + z + .3, self.z + back + .3, kind)


def _river_tower(M, S, v, fine) -> None:
    """Beside the river front's middle, thin as candles: square to the roofs, then eight-sided twice, then a spire of stone with leaves on its edges and somebody on the tip."""
    u, half = -33.4, 3.7
    for W in _walls(M, S, shapely.box(u - half, v - half, u + half, v + half)):
        x = half
        holes = [_head(M, x, 1.5, 6.6, 10.9), _slits(x, 1.7, 13.0, 15.3, 2), _head(M, x, 2.0, 17.6, 23.0)]
        W.plate(shapely.box(0, LOW, W.L, 29.0).difference(shapely.union_all(holes)), 0, -.6, BLANK)
        _light(W, x, 1.5, 6.6, 10.9, 1, fine)
        _light(W, x, 2.0, 17.6, 23.0, 2, fine)
        W.flat(holes[1], -.5, GLASS)
        _peak(W, x, 1.7, 21.6, 3.4, 0, .4, fine)
        for y in (5.2, 12.2, 17.0, 26.2, 29.0)[0 if fine else 2:]:
            W.ledge(y, .45, .45)
        _tiny(W, .9, W.L - .9, 26.4, 28.4, fine, .75, .16)
        _light(SimpleWall(W, .32), x, 1.6, 2.4, 5.0, 1, False)
    for i in (-1, 1):
        for j in (-1, 1):
            for k, (h, y0, y1) in enumerate(((1.15, LOW, 10.5), (.95, 10.5, 19.0), (.75, 19.0, 30.4))):
                c = S.w(u + i * (half + .1), v + j * (half + .1))
                M.box(c, S.e, (h, h), S.y + y0, S.y + y1, BLANK)
                o.tent(M, o.square(c, S.e, h + .12), S.y + y1, (c[0], S.y + y1 + 1.6, c[1]), TRIM, .0)
                a, b = u + i * (half + .1), v + j * (half + .1)
                for W in _walls(M, S, shapely.box(a - h, b - h, a + h, b + h)) if fine else ():
                    mid = (np.array(W.p) + W.q) / 2 - (a, b)
                    if mid @ (i, j) > 0:
                        _tiny(W, .15, W.L - .15, max(y0, 5.4) + .4, y1 - 1.8, True, h, .12)
                        _peak(W, h, h * .9, y1 - 1.5, 2.2, 0, .2, True)
            _spike(M, S, c, S.e, 1.25, 30.2, 9.4, fine, 3)
            _spike(M, S, S.w(u + i * (half + 1.0), v + j * (half + 1.0)), S.e, .7, 10.0, 4.4, fine, 1)
            _spike(M, S, S.w(u + i * (half + .8), v + j * (half + .8)), S.e, .55, 18.4, 3.8, fine, 1)
    c = S.w(u, v)
    for r, y0, y1, w, a, b in ((3.5, 28.8, 40.6, 1.45, 31.0, 38.2), (2.6, 40.4, 50.0, 1.05, 42.4, 48.0)):
        for W in _around(M, S, u, v, r, 8, math.pi / 8):
            x = W.L / 2
            g = _head(M, x, w, a, b)
            W.plate(shapely.box(0, y0, W.L, y1).difference(g), 0, -.4, BLANK)
            _light(W, x, w, a, b, 1 if r < 3 else 2, fine, .4, False)
            _peak(W, x, W.L * .42, b - .2, W.L * .95, 0, .25, fine)
            W.ledge(y1, .4, .4)
            _spike(M, S, W.P(0, 0, .12)[::2], W.d, .55 if r > 3 else .45, y1 - 3.2, 7.0 if r > 3 else 5.6, fine, 1)
            if fine:
                W.box(-.2, .2, y0, y1 - 3.2, 0, .3, TRIM)
    R, tip = 2.15, 67.0
    P = [(c[0] + R * math.cos(t), c[1] + R * math.sin(t)) for t in np.arange(8) * TAU / 8 + math.pi / 8]
    o.tent(M, P, S.y + 49.9, (c[0], S.y + tip, c[1]), BLANK)
    for q in P if fine else ():
        way = (np.array(q) - c) / R
        for k in np.linspace(.04, .9, 13):
            leaf(M, tuple(np.array(c) + way * R * (1 - k)), S.y + 49.9 + (tip - 49.9) * k, .42 * (1 - k * .4), way)
    o.lathe(M, c, [(.2, S.y + tip - 1.2), (.5, S.y + tip - .8), (.5, S.y + tip - .5), (.2, S.y + tip - .3)], 8, TRIM, crease=.5)
    if fine:
        with wearing(M, TRIM=M.wear[SHEET]):
            saint(M, c, S.y + tip - .35, 2.6, -S.e, 1, "t")


def _shoulder(M, S, s, fine) -> None:
    """What ties a river tower to the house behind it."""
    v0, v1 = sorted((s * 17.0, s * 25.7))
    for W in _walls(M, S, shapely.box(-30.2, v0, -22.6, v1)):
        x = W.L / 2
        lit = fine and abs(W.n @ S.e) < .1 and (W.p[1] * s) > 20
        g = _head(M, x, 1.9, 16.4, 21.4)
        W.plate(shapely.box(0, LOW, W.L, 26.0).difference(g) if lit else shapely.box(0, LOW, W.L, 26.0), 0, -.5, BLANK)
        if lit:
            _light(W, x, 1.9, 16.4, 21.4, 2, fine, .5)
            for y in (FLOOR, 12.2, 15.0):
                W.ledge(y, .4, .4)
        W.ledge(26.0, .5, .45)
        _peak(W, x, x * .8, 26.0, 4.4, -.4, .1, fine)
    _hip(M, S, -30.0, -22.8, v0 + .2, v1 - .2, 25.9, 30.5, 2.6)


def _terrace(M, S, s, fine) -> None:
    """The walk before the arcade: a wall of big blocks down to the quay, and a broad flight through it."""
    a, b = 25.6, HALL[1]
    u1, st = -34.0, (52.0, 71.0)
    parts = [(a, st[0]), (st[1], b)]
    for v0, v1 in parts:
        p, q = sorted((s * v0, s * v1))
        W = Wall(M, S, (u1, p), (u1, q))
        W.plate(shapely.box(0, LOW, W.L, FLOOR), 0, 0, BLANK)
        W.box(0, W.L, LOW, -.6, 0, .4, BLANK, top=.3)
        W.ledge(FLOOR, .4, .35)
        _rail(W, FLOOR, 1.0, 0, W.L, -.4, 5.2, fine, .6, .7)
    _deck(M, S, shapely.box(u1, min(s * a, s * b), -WINGS[0] - .02 + 4.3, max(s * a, s * b)).difference(shapely.box(u1 - 1, min(s * st[0], s * st[1]), -26.5, max(s * st[0], s * st[1]))), FLOOR)
    p, q = sorted((s * st[0], s * st[1]))
    _stair(M, S, (-37.0, p + .8), (-37.0, q - .8), 36, 10.5 / 36, -1.6, FLOOR, LOW)
    for v, e in ((p, 1), (q, -1)):  # the terrace's own ends, and the stairs' cheeks before them
        W = Wall(M, S, *(((u1, v), (-26.4, v)) if e > 0 else ((-26.4, v), (u1, v))))
        W.flat(shapely.box(0, LOW, W.L, FLOOR + .3), .0, BLANK)
    for v in (p, q):  # its cheeks, that slope as it does
        m, slope = v + (.4 if v == p else -.4), [(-38.2, -.6), (-26.4, FLOOR + 1.0), (-25.6, FLOOR + 1.0), (-25.6, LOW), (-38.2, LOW)]
        for e in (-1, 1):
            W = Wall(M, S, *(((-38.2, m + .5), (-25.6, m + .5)) if e > 0 else ((-25.6, m - .5), (-38.2, m - .5))))
            W.flat(shapely.Polygon([((u + 38.2) if e > 0 else (-25.6 - u), y) for u, y in slope]), 0, BLANK)
        for (u0, y0), (u1, y1) in zip([(-38.2, LOW), *slope], slope[:3]):
            quad(M, [(*S.w(u, m + e)[:1], S.y + y, S.w(u, m + e)[1]) for u, y, e in ((u0, y0, -.5), (u1, y1, -.5), (u1, y1, .5), (u0, y0, .5))], (-S.e[0] * .3, .9, -S.e[1] * .3) if u1 > u0 else (-S.e[0], 0, -S.e[1]), TRIM)


def _square_side(M, S, fine) -> None:
    """East: a broad block before the great stairs, its middle a step forward between two towers with high roofs."""
    for s in (-1, 1):
        run = (lambda *q: q) if s > 0 else (lambda p, q: ((q[0], -q[1]), (p[0], -p[1])))
        _palace(M, S, *run((75.7, 38.7), (75.7, 14.4)), 5, fine)
        _palace(M, S, *run((60.2, 38.7), (75.7, 38.7)), 3, fine)
        _palace(M, S, *run((60.2, 32.2), (60.2, 38.7)), 1, fine, ends=(False, False))
        _palace(M, S, *run((75.7, 14.4), (81.2, 14.4)), 1, fine, ends=(False, False))
        _turret(M, S, 77.6, s * 11.0, 3.3, PARAPET - 1, 31.5, 41.0, 50.0, fine)
        _turret(M, S, 73.2, s * 36.2, 2.4, PARAPET - 1, 29.5, 35.0, 44.0, fine)
        v0, v1 = sorted((s * 38.3, s * 13.5))
        _hip(M, S, 60.6, 75.3, v0, v1, PARAPET - .1, 33.5, 4.2)
        _crest(M, S, 64.8, 71.1, v0 + 4.2, v1 - 4.2, 33.5, fine)
    W = _palace(M, S, (81.2, 14.4), (81.2, -14.4), 5, fine, door=True)
    _hip(M, S, 61, 80.8, -14, 14, PARAPET - .1, 37.0, 5.0)
    _crest(M, S, 66, 75.8, -9, 9, 37.0, fine)
    m = W.L / 2
    for k in (-1, 0, 1):
        _peak(W, m + k * W.L / 5, 2.3, PARAPET, 6.0, -.3, .3, fine)
    B = Wall(M, S, (60.2, 32), (60.2, -32))
    B = B if B.n @ S.e < 0 else Wall(M, S, (60.2, -32), (60.2, 32))
    B.plate(shapely.box(0, EAVE, B.L, PARAPET), 0, 0, BLANK)
    _stair(M, S, (90.6, 9.4), (90.6, -9.4), 20, 9.4 / 20, 0, 3.0, -1)
    for s in (-1, 1):
        for i, (u0, u1, y) in enumerate(((81.4, 85.0, 3.4), (85.0, 88.6, 2.2), (88.6, 91.0, 1.2))):
            M.box(S.w((u0 + u1) / 2, s * 10.1), S.e, ((u1 - u0) / 2, .8), S.y - 1, S.y + y, TRIM)


def _drum(M, S, fine) -> None:
    """Sixteen sides: tall windows, round ones, a gallery, a pinnacle on every edge and an arch leaning on it; then the ribbed shell and its spire, dark as iron."""
    c, y, n = S.w(0, 0), S.y, 16
    turn = math.pi / n
    R, top = 12.1, 55.4
    _cone = [(16.6, 27.0), (11.9, 32.2)]
    ring = lambda r: _around(M, S, 0, 0, r, n, turn)
    for W in ring(16.4):
        W.plate(shapely.box(0, EAVE, W.L, 27.0), 0, 0, BLANK)
        W.ledge(27.1, .4, .4)
    o.lathe(M, c, [(r / math.cos(turn) * .99, y + h) for r, h in _cone], n, PITCHED, start=turn - math.atan2(S.e[1], S.e[0]) * 0 + math.atan2(S.e[1], S.e[0]))
    for i, W in enumerate(ring(R)):
        x, w = W.L / 2, 2.5
        tall, eye = _head(M, x, w, 33.4, 44.0), foils(x, 48.4, 1.15, 6)
        W.plate(shapely.box(0, EAVE, W.L, top).difference(shapely.union_all([tall, eye])), 0, -.8, BLANK)
        _light(W, x, w, 33.4, 44.0, 2, fine, .8)
        W.flat(eye, -.6, GLASS)
        for h in (32.8, 46.2) if fine else ():
            W.ledge(h, .4, .4)
        W.ledge(50.9, .5, .5)
        W.ledge(top, .6, .7)
        if fine:
            W.plate(shapely.Point(x, 48.4).buffer(1.55, 5).difference(shapely.Point(x, 48.4).buffer(1.2, 5)), .18, 0, TRIM)
            m = 4
            for j in range(m):  # the gallery, open to the shade
                a = .55 + (W.L - 1.1) * j / m
                q = _head(M, a + (W.L - 1.1) / m / 2, .68, 51.3, 54.2, 4)
                W.flat(q, .05, GLASS)
            hole = shapely.union_all([_head(M, .55 + (W.L - 1.1) * (j + .5) / m, .72, 51.3, 54.3, 4) for j in range(m)])
            W.plate(shapely.box(.4, 51.0, W.L - .4, 54.7).difference(hole), .4, 0, TRIM)
            _peak(W, x, 1.75, 42.8, 3.2, 0, .3, True)
        else:
            W.flat(shapely.box(.8, 51.4, W.L - .8, 54.2), .05, GLASS)
        # the edge: a shaft up to the gallery, and its pinnacle
        t = turn + i * TAU / n
        way = S.e * math.cos(t) + np.array([-S.e[1], S.e[0]]) * math.sin(t)
        for r, h, y0, y1 in ((R + .1, .62, EAVE, 47.0), (R + .1, .48, 46.0, top + .5)):
            M.box(tuple(np.array(c) + way * r), way, (h, h), y + y0, y + y1, BLANK)
        _spike(M, S, np.array(c) + way * (R + .1), way, .95, top + .5, 5.4, fine, 1)
        if abs(abs(math.sin(2 * t)) - 1) < .5 and abs(math.cos(2 * t)) < .5 and i % 2 == 9:
            continue
        # the pier outside it, its pinnacle, and the arch thrown up to the drum
        q = np.array(c) + way * 18.8
        r0 = 18.2
        M.box(tuple(q), way, (1.3, .55), y + EAVE, y + 36.0, BLANK)
        M.box(tuple(np.array(c) + way * 18.4), way, (.85, .5), y + 36.0, y + 40.0, BLANK)
        _spike(M, S, np.array(c) + way * 19.2, way, .85, 36.0, 6.0, fine, 1)
        _spike(M, S, np.array(c) + way * 18.3, way, .95, 40.0, 6.0, fine, 1)
        for a, b in ((38.6, 46.0),):
            _flyer(M, S, r0 * math.cos(t), r0 * math.sin(t), (R + .4) * math.cos(t), (R + .4) * math.sin(t), a, b, .7, .5)
    # the shell
    spring, H, r = 57.0, 15.6, 11.7
    e0 = math.atan2(S.e[1], S.e[0]) + turn
    prof = [(r, top - .2), (r, spring)] + [(r * math.cos(t), spring + H * math.sin(t)) for t in np.linspace(.08, 1.0, 12 if fine else 6)]
    r1, h1 = prof[-1]
    P = [(a, y + b) for a, b in prof]
    o.lathe(M, c, P, 64 if fine else 24, PITCHED, crease=1)
    o.great_ribs(M, c, P, n, .33, .42, SHEET, e0) if fine else o.ribs(M, c, P, n, .36, SHEET, e0, .3)
    cap = [(r1, y + h1), (r1 * .62, y + h1 + 1.9), (2.2, y + 74.0)]
    o.lathe(M, c, cap, 32 if fine else 16, PITCHED, crease=1)
    o.ribs(M, c, cap, n, .26, SHEET, e0, .25)
    o.lathe(M, c, [(r1 + .1, y + h1 - .3), (r1 + .45, y + h1 - .1), (r1 + .45, y + h1 + .25), (r1 - .3, y + h1 + .3)], 32 if fine else 16, SHEET, crease=.4)
    for i in range(32 if fine else 8):  # a crown of small dark gables
        t = e0 + i * TAU / (32 if fine else 8)
        w, q = np.array([math.cos(t), math.sin(t)]), np.array(c)
        k = q + w * (r1 + .3)
        o.lathe(M, tuple(k), [(.18, y + h1), (.12, y + h1 + 1.2), (0, y + h1 + (2.6 if i % 2 == 0 else 1.7))], 4, SHEET, crease=2)
    # the lantern and the spire
    o.lathe(M, c, [(2.4, y + 73.6), (2.7, y + 74.0), (2.7, y + 74.5), (1.75, y + 74.9), (1.75, y + 76.0), (1.35, y + 76.2),
                    (1.35, y + 80.6), (1.9, y + 80.9), (1.9, y + 81.3), (1.05, y + 81.6), (.85, y + 83.8), (.38, y + 89.5), (.1, y + 94.6), (0, y + 95.0)], 8, SHEET, crease=.3)
    for i in range(8):
        t = e0 + i * TAU / 8
        w = np.array([math.cos(t), math.sin(t)])
        for r_, a, b in ((2.25, 74.4, 80.2), (1.65, 80.9, 85.2))[:2 if fine else 1]:
            k = np.array(c) + w * r_
            o.lathe(M, tuple(k), [(.2, y + a), (.17, y + a + (b - a) * .55), (.3, y + a + (b - a) * .6), (0, y + b)], 4, SHEET, crease=2)
        if fine:
            q = np.array(c) + w * 1.9
            M.box(tuple(q), w, (.45, .08), y + 78.2, y + 78.6, SHEET, under=True)
            for h in np.arange(84.5, 92, .9):
                o.lathe(M, tuple(np.array(c) + w * (.86 - (h - 83.8) * .082 + .05)), [(.02, y + h - .12), (.13, y + h), (.02, y + h + .2)], 4, SHEET, crease=2)
    with wearing(M, GILT=(K.GOLD, "#b98f3a", 0)):
        o.lathe(M, c, [(.05, y + 93.9), (.24, y + 94.2), (.05, y + 94.5), (.03, y + 96.0), (0, y + 96.1)], 8, GILT, crease=2)


# ------------------------------------------------------------------------------------------------ Berlin: the gate

TOP, CORNICE, ATTIC = 13.5, 16.8, 19.9  # the columns' heads, the cornice's top, the attic's
AXES = [-14.95, -9.35, -3.75, 3.75, 9.35, 14.95]  # of the columns: the middle passage is broader


def _gate(M, S, fine) -> None:
    f, b = 1.55, 11.35
    body = shapely.box(.7, -15.8, 12.2, 15.8)
    for s in AXES:
        for u in (f, b):
            _doric(M, S, u, s, .12, TOP, .88, fine)
        outer = abs(s) > 14
        _cross_wall(M, S, s, fine, outer)
    _deck(M, S, body, TOP + .02, TRIM, False)
    _doric_beam(M, S, body, TOP, CORNICE, fine, 1.2)
    _deck(M, S, body.buffer(.9, join_style="mitre"), CORNICE + .04)
    # the attic: a long plain wall set back, steps before it that climb to the middle, and there a block with a relief
    for s in (-1, 1):
        g = shapely.box(3.3, min(s * 4, s * 16.3) + (.0 if s > 0 else .6), 9.6, max(s * 4, s * 16.3) - (.6 if s > 0 else .0))
        for W in _walls(M, S, g):
            W.plate(shapely.box(0, CORNICE, W.L, ATTIC - .3), 0, 0, BLANK)
            W.box(-.35, W.L + .35, ATTIC - .55, ATTIC - .2, 0, .4, TRIM)
            W.box(-.45, W.L + .45, ATTIC - .2, ATTIC, 0, .5, TRIM)
            for x in np.arange(.5, W.L, 1.35) if fine else ():
                W.box(x - .28, x + .28, ATTIC - .78, ATTIC - .55, 0, .38, TRIM)
        _deck(M, S, g.buffer(.4, join_style="mitre"), ATTIC - .01)
        for k in range(5):
            y1, end = CORNICE + .45 * (k + 1), 14.6 - 2.0 * k
            for u0, u1 in ((1.0 + .42 * k, 3.4), (9.5, 11.9 - .42 * k)):
                v0, v1 = sorted((s * 4.4, s * end))
                M.box(S.w((u0 + u1) / 2, (v0 + v1) / 2), S.e, ((u1 - u0) / 2, (v1 - v0) / 2), S.y + CORNICE + .02, S.y + y1, TRIM)
    mid = shapely.box(.95, -4.7, 11.95, 4.7)
    for W in _walls(M, S, mid):
        W.plate(shapely.box(0, CORNICE, W.L, 20.0), 0, 0, BLANK)
        W.box(-.1, W.L + .1, CORNICE, CORNICE + .35, 0, .14, TRIM)
        W.box(-.3, W.L + .3, 19.75, 20.05, 0, .34, TRIM)
        W.box(-.55, W.L + .55, 20.05, 20.4, 0, .6, TRIM)
        for x in np.arange(.6, W.L, 1.35) if fine else ():
            W.box(x - .28, x + .28, 19.5, 19.75, 0, .5, TRIM)
        if W.L < 10:
            W.plate(shapely.box(.75, 17.35, W.L - .75, 19.45).difference(shapely.box(.95, 17.5, W.L - .95, 19.3)), .14, 0, TRIM)
            for i in range(15 if fine else 0):
                q = W.P(1.35 + i * (W.L - 2.7) / 14, 0, .02)[::2]
                o.carved(M, f"t{i * 5 % 6}", q, S.y + 17.52, tuple(W.n), (1.75 * (-1 if i % 2 else 1), 1.7, .9))
    _deck(M, S, mid.buffer(.55, join_style="mitre"), 20.38)
    M.box(S.w(6.1, 0), S.e, (3.4, 3.7), S.y + 20.35, S.y + 20.62, SHEET)
    y = S.y + 20.6
    c = _chariot(M, S, 7.6, y, fine)
    # her staff with a wreath, and a bird on it
    p = np.array(c) - S.e * .6 + np.array([-S.e[1], S.e[0]]) * -.75
    o.lathe(M, tuple(p), [(.07, y + 1.2), (.05, y + 4.3)], 6, SHEET)
    w = np.array([-S.e[1], S.e[0]])
    for i in range(14 if fine else 6):
        a, b_ = (TAU * (i + k) / (14 if fine else 6) for k in (0, 1))
        P = [(p[0] + w[0] * .5 * math.cos(t), y + 4.75 + .5 * math.sin(t), p[1] + w[1] * .5 * math.cos(t)) for t in (a, b_)]
        _stick(M, P[0], P[1], .1, SHEET)
    _bird(M, p, y + 5.25, -S.e)
    for s in (-1, 1):
        _lodge(M, S, s, fine)


def _chariot(M, S, u, y, fine):
    """Four horses of bronze abreast, the outer ones turning away, and somebody with wings who drives them; where she stands."""
    f, g = -S.e, np.array([S.e[1], -S.e[0]])
    c = np.array(S.w(u, 0))
    for x, z, rear, a in ((-3.0, 3.3, .16, -.34), (-1.05, 3.9, .10, -.05), (1.05, 3.9, .14, .05), (3.0, 3.3, .20, .34)):
        _horse(M, c + g * x + f * z, y, 4.3, f + g * a, rear, turn=a * .8, sides=12)
        _stick(M, (*(c + g * x * .45 + f * .8),)[:1] + (y + 1.0,) + (float((c + g * x * .45 + f * .8)[1]),), (float((c + g * x + f * (z - .8))[0]), y + 2.1, float((c + g * x + f * (z - .8))[1])), .04, SHEET)
    a0, n = math.atan2(f[1], f[0]) - 1.9, 16 if fine else 6
    for r, k in ((1.05, 1), (.97, -1)):  # the car, open to the back
        T = (a0 + np.arange(n + 1) * 3.8 / n)[::-k]
        o.sheet(M, np.array([[(c[0] + r * w * math.cos(t), y + v, c[1] + r * w * math.sin(t)) for t in T] for v, w in ((.75, .8), (1.0, .97), (1.8, 1.0), (1.95, 1.08))]),
                np.array([[(k * math.cos(t), 0, k * math.sin(t)) for t in T]] * 4), SHEET)
    M.box(tuple(c), f, (1.0, .8), y + .62, y + .85, SHEET, under=True)
    with wearing(M, TRIM=M.wear[SHEET]):
        for e in (-1, 1):
            o.wheel(M, c + g * e * 1.15, f * e, 0, y + .92, .9, 8, fine, SHEET)
            o.wheel(M, c + g * e * 1.1, -f * e, 0, y + .92, .9, 8, fine, SHEET)
        saint(M, c, y + .85, 3.1, f, 1, "n" if fine else "t")
    _wings(M, c, y + 1.1, 2.3, f, SHEET, .32)
    return c


def _stick(M, p, q, r, kind) -> None:
    """A square rod between two points."""
    p, q = np.array(p, float), np.array(q, float)
    d = (q - p) / max(np.linalg.norm(q - p), 1e-9)
    a = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0))
    a /= np.linalg.norm(a)
    b = np.cross(d, a)
    for u, v in ((a, b), (b, -a), (-a, -b), (-b, a)):
        quad(M, [p + (u + v) * r, p + (u - v) * r, q + (u - v) * r, q + (u + v) * r], tuple(u), kind)


def _bird(M, c, y, way) -> None:
    side = np.array([-way[1], way[0]])
    o.lathe(M, tuple(c), [(.03, y), (.17, y + .22), (.2, y + .5), (.1, y + .72), (.13, y + .84), (0, y + 1.0)], 7, SHEET, crease=2)
    P = lambda x, h, z=0.0: (c[0] + side[0] * x + way[0] * z, y + h, c[1] + side[1] * x + way[1] * z)
    for s in (-1, 1):
        for z in (.03, -.03):
            for i in range(4):
                a, b = i / 4, (i + 1) / 4
                quad(M, [P(s * (.12 + .75 * a), .55 + .55 * a, z), P(s * (.12 + .75 * b), .55 + .55 * b, z), P(s * (.16 + .82 * b), .55 * b + .12, z), P(s * (.13 + .80 * a), .5 * a + .08, z)], (way[0] * z, 0, way[1] * z), SHEET)


def _doric(M, S, u, v, y0, y1, r, fine, flutes=20, foot=True) -> None:
    c = S.w(u, v)
    if foot:
        k = r * .5
        o.lathe(M, c, [(r * 1.34, S.y - .3), (r * 1.34, S.y + y0 + .1), (r * 1.26, S.y + y0 + .14), (r * 1.3, S.y + y0 + k * .6), (r * 1.12, S.y + y0 + k * .8), (r * 1.0, S.y + y0 + k)], 24 if fine else 8, TRIM, crease=.7)
        y0 += k
    _column(M, S, u, v, y0, y1, r, fine, "doric", flutes, d=S.e, n=20)


def _cross_wall(M, S, s, fine, outer) -> None:
    """Between a column before and one behind: the side of a passage, with a round and a square relief sunk in it."""
    t, u0, u1 = .62, 2.2, 10.7
    for W in _walls(M, S, shapely.box(u0, s - t, u1, s + t)):
        if W.L < 3:
            W.plate(shapely.box(0, -.3, W.L, TOP), 0, 0, BLANK)
            continue
        cuts = [shapely.box(x - 1.0, 5.2, x + 1.0, 6.9) for x in (W.L * .28, W.L * .72)] + [shapely.affinity.scale(shapely.Point(x, 9.6).buffer(1, 7), .82, 1.05) for x in (W.L * .28, W.L * .72)]
        W.plate(shapely.box(0, -.3, W.L, TOP).difference(shapely.union_all(cuts)), 0, -.12, BLANK)
        with wearing(M, BLANK=(K.STONE, "#9c8d72", .9)):
            for g in cuts:
                W.flat(g, -.11, BLANK)
                if fine:
                    x, y = g.centroid.coords[0]
                    o.carved(M, f"t{int(x * 3 + s) % 6}", W.P(x, 0, -.1)[::2], S.y + y - .75, tuple(W.n), (1.5, 1.45, .5), BLANK)
        W.box(0, W.L, -.3, .7, 0, .1, TRIM)
        W.box(0, W.L, 11.6, 11.9, 0, .1, TRIM)


def _doric_beam(M, S, g, y0, y1, fine, step, out=.95) -> None:
    """Architrave, a frieze of grooved blocks with figures between them, and a cornice on flat blocks."""
    h = y1 - y0
    prof = [(0, y0), (0, y0 + h * .31), (.08, y0 + h * .31), (.08, y0 + h * .36), (0, y0 + h * .37), (0, y0 + h * .70), (.12, y0 + h * .71), (.12, y0 + h * .75), (out * .85, y0 + h * .79),
            (out * .85, y0 + h * .90), (out, y0 + h * .93), (out, y1), (-.3, y1 + .02)]
    o.moulding(M, _path(S, g, 15), [(a, S.y + b) for a, b in prof], True)
    if not fine:
        return
    for W in _walls(M, S, g, 1):
        n = max(2, round(W.L / step))
        n += n % 2
        w = W.L / n
        a, b = y0 + h * .37, y0 + h * .70
        for i in range(n + 1):
            x = min(max(w * i, w * .2), W.L - w * .2)
            if i % 2 == 0 or w > 1.4:
                for k in (-1, 0, 1):
                    W.box(x + k * w * .13 - w * .045, x + k * w * .13 + w * .045, a, b, 0, .09, TRIM)
                W.box(x - w * .2, x + w * .2, b - .1, b, 0, .11, TRIM)
                W.box(x - w * .2, x + w * .2, y0 + h * .27, y0 + h * .31, 0, .05, TRIM)
            elif h > 2.5:
                o.carved(M, f"t{i * 7 % 6}", W.P(x, 0, .0)[::2], S.y + a + .05, tuple(W.n), ((b - a) * (1.5 if i % 4 < 2 else -1.5), (b - a) * .92, .5))
            W.box(x - w * .2, x + w * .2, y0 + h * .755, y0 + h * .80, .1, out * .8, TRIM)


def _eaves(M, S, u0, u1, a, b, y, h) -> None:
    """Closes the sides under the roof that _gable lays, which floats a little over its cornice."""
    for v, s in ((a, -1), (b, 1)):
        M.box(S.w((u0 + u1) / 2, v + s * h * .21), S.e, ((u1 - u0) / 2, h * .21), S.y + y - .12, S.y + y + h * .285, TRIM, under=True)


def _lodge(M, S, s, fine) -> None:
    """The lodge beside the gate, a little temple that comes forward to the square, and the open hall of columns that joins it to the gate."""
    y1, y2, r = 8.6, 10.7, .56
    v0, v1 = 20.6, 31.0  # the lodge's columns
    hall, temple = _sides([(1.4, 17.4, 11.3, 32.6)])[0 if s < 0 else 1], _sides([(-16.2, v0 - .5, 1.4, v1 + .5)])[0 if s < 0 else 1]
    both = shapely.union_all([hall, temple])
    _deck(M, S, both, y1 + .02, TRIM, False)
    _doric_beam(M, S, both, y1, y2, fine, 1.05, .6)
    with wearing(M, BLANK=(K.PLASTER, "#d9caa6", 0)):
        for W in _walls(M, S, shapely.box(-13.6, min(s * 22.4, s * 29.4), .2, max(s * 22.4, s * 29.4))):
            n, b, xs = _bays(W, 4.4)
            if W.L < 8:
                xs = [W.L / 2]
            holes = [shapely.box(x - .7, .9, x + .7, 3.7) for x in xs] + [shapely.box(x - .7, 5.6, x + .7, 7.1) for x in xs]
            W.plate(shapely.box(0, -.3, W.L, y1).difference(shapely.union_all(holes)), 0, -.3, BLANK)
            for x in xs:
                _window(W, x, 1.4, .9, 3.7, "c", .3, fine, panes=(2, 4), frame=.16)
                _window(W, x, 1.4, 5.6, 7.1, "", .3, fine, panes=(2, 2), frame=0)
            W.box(0, W.L, -.3, .5, 0, .08, TRIM)
        # the hall's far end is a wall
        W = Wall(M, S, *(((1.4, s * 32.2), (11.3, s * 32.2)) if s < 0 else ((11.3, 32.2), (1.4, 32.2))))
        W.plate(shapely.box(0, -.3, W.L, y1), 0, 0, BLANK)
        V = Wall(M, S, *(((11.3, s * 32.6), (1.4, s * 32.6)) if s < 0 else ((1.4, 32.6), (11.3, 32.6))))
        V.plate(shapely.box(0, -.3, V.L, y1), 0, 0, BLANK)
    M.box(S.w(-7.4, s * (v0 + v1) / 2), S.e, (9.3, 6.2), S.y - .3, S.y + .14, LEVEL)
    for i in range(4):
        v = s * (v0 + (0, 3.0, 7.4, 10.4)[i])
        _doric(M, S, -15.6, v, .14, y1, r, fine)
        if i in (0, 3):
            for k in range(1, 6):
                _doric(M, S, -15.6 + 3.05 * k, v, .14, y1, r, fine)
    for i in range(5):
        for u in (2.1, 10.6):
            v = 18.4 + 3.3 * i
            if not (u < 5 and v0 - 1 < v < v1 + 1 and i in ()):
                _doric(M, S, u, s * v, .1, y1, r, fine)
    # roofs of green copper: a gable to the square, flat over the hall
    a, b = sorted((s * (v0 - .5), s * (v1 + .5)))
    with wearing(M, LEVEL=(K.PLASTER, "#86a594", 0)):
        _gable(M, S, -16.2, a, b, y2, 2.3, y2 - y1, 6.0, fine)
        _deck(M, S, hall.buffer(.45, join_style="mitre"), y2 + .05)
        _eaves(M, S, -16.4, 6.0, a, b, y2, y2 - y1)
        m = (a + b) / 2
        quad(M, [(*S.w(6.0, a)[:1], S.y + y2 + .3, S.w(6.0, a)[1]), (*S.w(6.0, b)[:1], S.y + y2 + .3, S.w(6.0, b)[1]), (S.w(6.0, m)[0], S.y + y2 + 3.0, S.w(6.0, m)[1])], (S.e[0], 0, S.e[1]), LEVEL)
    if fine:
        o.carved(M, "t2", S.w(-16.25, m), S.y + y2 + .2, tuple(-S.e), (1.5, 1.5, .5))


# ------------------------------------------------------------------------------------------------ Berlin: the Reichstag

R1, R2, R3, R4 = 5.6, 19.6, 23.6, 25.1  # the great columns' foot, their heads, the cornice, the rail
YARDS = [(38.0, 25.9, 66.2, 41.4)]
GLOBE = 51.8, 0.2, 19.4  # the dome: where, and how broad


def _reich(M, S, fine) -> None:
    core, yards = _reichstag(-.75), shapely.union_all(_sides(YARDS))
    crown = _reichstag(-.1)
    _deck(M, S, core.difference(yards), R3 + .05)
    for g in shapely.get_parts(yards):
        _yard(M, S, g)
    for W in _walls(M, S, core, .05):
        _face(M, S, W, fine)
    _lid_ring(M, S, crown, core)
    _beam(M, S, crown, R2, R3 - R2, fine, .85)
    for W in _walls(M, S, crown, 3.0):
        if W.p[0] < 7.5 and abs(W.p[1] + W.q[1]) < 1:
            continue  # (the pediment stands there)
        _rail(W, R3, R4 - R3, 0, W.L, -.5, 5.6, fine, .9, .8)
        n = max(1, round(W.L / 5.6))
        for i in range(1, n) if fine else ():
            _urn(M, S, W.P(W.L * i / n, 0, -.5)[::2], R4 + .05, 2.1)
    for u in (16.9, 87.3):
        for s in (-1, 1):
            _corner_tower(M, S, u, s * 57.0, fine)
    _porch(M, S, fine)
    _east(M, S, fine)
    _globe(M, S, fine)


def _lid_ring(M, S, crown, core) -> None:
    _deck(M, S, crown.difference(core.buffer(-.1)), R2 + .02, TRIM, False)


def _urn(M, S, c, y, h) -> None:
    """The little stone finials along the rail, black with weather."""
    with wearing(M, TRIM=(K.STONE, "#6f6758", WHOLE)):
        a = S.y + y
        M.box(tuple(c), S.e, (.36, .36), a - .1, a + h * .2, TRIM)
        o.lathe(M, tuple(c), [(.18, a + h * .2), (.38, a + h * .42), (.36, a + h * .56), (.15, a + h * .66), (.24, a + h * .74), (.12, a + h * .86), (0, a + h)], 8, TRIM, crease=.9)


def _yard(M, S, g) -> None:
    P = _loop(g)[::-1]
    for p, q in zip(P, P[1:] + P[:1]):
        W = Wall(M, S, p, q)
        n, b, xs = _bays(W, 4.8)
        W.plate(shapely.box(0, -.5, W.L, R3 + .9), 0, -.6, BLANK)
        for x in xs:
            for y0, y1 in ((1.6, 4.2), (7.4, 12.2), (14.4, 17.6)):
                W.flat(shapely.box(x - 1, y0, x + 1, y1), .04, GLASS)
        W.box(0, W.L, R3 + .4, R3 + 1.0, -.1, .3, TRIM)


def _foot(W: Wall, xs, fine) -> None:
    """The ground floor of great rough blocks, a low window under each great one."""
    w = min(1.7, W.L * .4)
    holes = shapely.union_all([shapely.box(x - w / 2, 1.9, x + w / 2, 3.9) for x in xs]) if xs else None
    g = shapely.box(0, -1.5, W.L, R1 - .5)
    W.plate(g.difference(holes) if xs else g, .35, -.35, BLANK)
    if xs:
        W.flat(holes, -.3, GLASS)
        if fine:
            for x in xs:
                for t in (-.28, 0, .28):
                    W.flat(shapely.box(x + t * w - .03, 1.9, x + t * w + .03, 3.9), -.1, IRON)
    if fine:
        n = 5
        for i in range(n):
            y0, y1 = 1.0 + i * (R1 - 1.55) / n, 1.0 + (i + 1) * (R1 - 1.55) / n
            row = shapely.box(-.3, y0 + .05, W.L + .3, y1 - .05)
            for q in shapely.get_parts(row.difference(holes) if xs else row):
                a, b, c, d = q.bounds
                if q.area > .99 * (c - a) * (d - b):
                    W.box(a, c, b, d, .35, .47, BLANK)
                else:
                    W.plate(q, .47, .35, BLANK)
    W.box(-.45, W.L + .45, -1.5, .95, .3, .75, BLANK, top=.2)
    W.box(-.4, W.L + .4, R1 - .55, R1, -.1, .75, TRIM)


def _half_column(W: Wall, x, fine, r=.62, z=.25) -> None:
    _column(W.M, W.S, *_uv(W, x, z), R1, R2, r, fine, d=W.d, plinth=.9, n=14)


def _uv(W, x, z):
    S, q = W.S, np.array(W.P(x, 0, z)[::2]) - W.S.c
    return float(q @ S.e), float(q @ np.array([-S.e[1], S.e[0]]))


def _face(M, S, W: Wall, fine) -> None:
    """One stretch of the outer wall: arched windows below, gabled square ones above, half columns between; or, under a tower, one great window between two columns that stand free."""
    u, v = (np.array(W.p) + W.q) / 2
    west = W.n @ S.e < -.9
    if W.L < 4.6:
        _foot(W, [], fine)
        W.plate(shapely.box(0, R1, W.L, R2 + .1), 0, 0, BLANK)
        if W.L > 1.4:
            _flat_column(W, W.L / 2, R1, R2, min(1.25, W.L * .7), .3, fine=fine)
        return
    if west and abs(v) < 1:
        return _behind_porch(W, fine)
    if abs(v) > 49 and 9 < W.L < 14.5:  # under a tower
        x = W.L / 2
        _foot(W, [x], fine)
        great, low = round_(x, 5.0, 12.6, 17.8), shapely.box(x - 1.35, 7.0, x + 1.35, 10.6)
        W.plate(shapely.box(0, R1, W.L, R2 + .1).difference(great.union(low)), 0, -.9, BLANK)
        _window(W, x, 5.0, 12.6, 17.8, "", .9, fine, True, (3, 3), .55)
        _window(W, x, 2.7, 7.0, 10.6, "p", .9, fine, panes=(2, 3), frame=.35)
        for s in (-1, 1):
            k = x + s * 4.35
            _column(M, S, *_uv(W, k, .95), R1, R2, .82, fine, plinth=1.1, rich=west, d=W.d, n=18)
            W.box(k - 1.25, k + 1.25, -1.5, R1, .3, 2.2, BLANK)
            W.box(k - 1.35, k + 1.35, R1 - .55, R1 + .01, .3, 2.3, TRIM)
            o.entablature(M, [W.P(*q)[::2] for q in ((k - .95, 0, .3), (k - .95, 0, 1.85), (k + .95, 0, 1.85), (k + .95, 0, .3))], S.y + R2, R3 - R2, 0, False, False, 0, fine)
            for y, up in ((R2 + .02, -1), (R3 - .02, 1)):
                e = .9 if up < 0 else 2.4
                quad(M, [W.P(k - e, y, 0), W.P(k + e, y, 0), W.P(k + e, y, 1.8 if up < 0 else 3.3), W.P(k - e, y, 1.8 if up < 0 else 3.3)], (0, up, 0), TRIM)
            with wearing(M, TRIM=(K.STONE, "#7d7362", WHOLE), BLANK=(K.STONE, "#7d7362", WHOLE)):
                W.box(k - .8, k + .8, R3 - .1, R3 + 1.7, .1, 1.7, BLANK)
                if fine:
                    saint(M, W.P(k, 0, .9)[::2], S.y + R3 + 1.7, 3.4, W.n, int(k + abs(v) + u), "n" if west else "f")
            _flat_column(W, x + s * 4.35, R1, R2, 1.5, .25, fine=fine)
        if fine:
            W.box(x - .5, x + .5, 17.3, 18.7, 0, .75, TRIM)
        return
    n, b, xs = _bays(W, 5.7, .4)
    _foot(W, xs, fine)
    w = min(2.5, b * .5)
    holes = [q for x in xs for q in (round_(x, w, 6.9, 12.3), shapely.box(x - w * .36, 14.3, x + w * .36, 17.3))]
    W.plate(shapely.box(0, R1, W.L, R2 + .1).difference(shapely.union_all(holes)), 0, -.8, BLANK)
    for x in xs:
        _window(W, x, w, 6.9, 12.3, "", .8, fine, True, (2, 3), .42)
        _window(W, x, w * .72, 14.3, 17.3, "p", .5, fine, panes=(2, 2), frame=.22)
        if fine:
            W.box(x - .3, x + .3, 11.9, 13.1, 0, .5, TRIM)
            _rail(W, 5.62, .95, x - w / 2, x + w / 2, -.15, 9, True, .2, .5)
    W.ledge(13.6, .35, .28)
    for i in range(n + 1):
        x = xs[0] - b / 2 + b * i
        if .5 < i < n - .5:
            _half_column(W, x, fine)
        else:
            _flat_column(W, min(max(x, .62), W.L - .62), R1, R2, 1.2, .3, fine=fine)


def _behind_porch(W: Wall, fine) -> None:
    """The wall in the shade of the great columns: tall openings of glass between flat columns."""
    m = W.L / 2
    _foot(W, [], fine)
    xs = [m + 5.3 * k for k in (-2, -1, 0, 1, 2)]
    g = [shapely.box(x - 1.65, R1 + .05, x + 1.65, 17.6) for x in xs]
    W.plate(shapely.box(0, R1, W.L, R2 + .1).difference(shapely.union_all(g)), 0, -1.2, BLANK)
    for x, q in zip(xs, g):
        W.flat(q, -1.15, GLASS)
        with wearing(W.M, IRON=(K.METAL, "#43484a", 0)):
            for t in (-.55, .55):
                W.flat(shapely.box(x + t - .05, R1, x + t + .05, 17.6), -1.08, IRON)
            for y in np.arange(R1 + 3, 17, 2.4):
                W.flat(shapely.box(x - 1.65, y - .05, x + 1.65, y + .05), -1.07, IRON)
    for i in range(6):
        _flat_column(W, m + 5.3 * (i - 2.5), R1, R2, 1.3, .3, fine=fine)
    for s in (-1, 1):
        _flat_column(W, m + s * 17.4, R1, R2, 1.5, .3, fine=fine)


def _porch(M, S, fine) -> None:
    """Six great columns under a gable, two more on each side of them, broad stairs before it, and over its back a high wall with a stone lantern at each end."""
    y = .02
    for i in range(6):
        _column(M, S, 1.75, 13.25 * (2 * i / 5 - 1), R1, R2, .86, fine, rich=True, plinth=1.0, n=22)
    for s in (-1, 1):
        _column(M, S, 5.2, s * 13.25, R1, R2, .86, fine, plinth=1.0, n=18)
    beam = shapely.box(.75, -14.25, 9, 14.25)
    _deck(M, S, beam, R2 + .03, TRIM, False)
    W = Wall(M, S, (.75, -14.25), (.75, 14.25))
    o.entablature(M, _path(S, beam, 15), S.y + R2, R3 - R2, 0, True, False, 0, fine)
    _gable(M, S, .75, -14.25, 14.25, R3, 6.0, R3 - R2, 12.5, fine, 11)
    _eaves(M, S, .6, 12.5, -14.25, 14.25, R3, R3 - R2)
    if fine:  # a shield between two who hold it, others who sit beside
        for i, (v, h) in enumerate(((-1.7, 4.3), (1.7, 4.3), (-3.6, 3.7), (3.6, 3.7), (-5.6, 2.9), (5.6, 2.9), (-7.4, 2.2), (7.4, 2.2))):
            o.carved(M, f"f{i * 5 % 6}", S.w(.55, v), S.y + R3 + .3, tuple(-S.e + np.array([-S.e[1], S.e[0]]) * (.5 if v > 0 else -.5)), (h * (1.35 if v > 0 else -1.35), h, h * .9))
        W.plate(shapely.Polygon([(13.2, R3 + .5), (15.3, R3 + .5), (15.6, R3 + 3.4), (15.0, R3 + 4.4), (13.5, R3 + 4.4), (12.9, R3 + 3.4)]), .5, .02, TRIM)
    _deck(M, S, shapely.box(-.1, -15.9, 8, 15.9), R1 + y)
    # stairs
    _stair(M, S, (-13.2, -13.6), (-13.2, 13.6), 34, 13.1 / 34, 0, R1, -1)
    for s in (-1, 1):
        a, b = sorted((s * 13.6, s * 16.4))
        for u0, u1, h in ((-13.0, -7.2, 2.0), (-7.2, -.1, R1 + .5)):
            M.box(S.w((u0 + u1) / 2, (a + b) / 2), S.e, ((u1 - u0) / 2, (b - a) / 2), S.y - 1, S.y + h - .35, BLANK)
            M.box(S.w((u0 + u1) / 2, (a + b) / 2), S.e, ((u1 - u0) / 2 + .15, (b - a) / 2 + .15), S.y + h - .35, S.y + h, TRIM, under=True)
        V = shapely.box(-.1, min(s * 13.6, s * 15.9), 7.6, max(s * 13.6, s * 15.9))
        for W in _walls(M, S, V):
            W.plate(shapely.box(0, -1, W.L, R1), 0, 0, BLANK)
    # the high wall behind the gable
    att = shapely.box(9.6, -18.2, 26.0, 18.2)
    for W in _walls(M, S, att):
        W.plate(shapely.box(0, R3, W.L, 30.6), 0, 0, BLANK)
        W.box(0, W.L, R3, R3 + 1.6, 0, .35, TRIM, top=.2)
        W.box(-.2, W.L + .2, 29.0, 29.3, 0, .25, TRIM)
        W.box(-.7, W.L + .7, 30.1, 30.6, 0, .75, TRIM)
        for x in np.arange(.5, W.L, 1.1) if fine else ():
            W.box(x - .25, x + .25, 29.65, 30.1, 0, .6, TRIM)
    _deck(M, S, att.buffer(.6, join_style="mitre"), 30.58)
    for s in (-1, 1):
        _stone_lantern(M, S, 12.4, s * 15.6, 30.6, fine)


def _stone_lantern(M, S, u, v, y, fine) -> None:
    c, a = S.w(u, v), S.y + y
    with wearing(M, TRIM=(K.STONE, "#857b69", WHOLE), BLANK=(K.STONE, "#857b69", .6)):
        M.box(c, S.e, (2.5, 2.5), a, a + .9, BLANK)
        M.box(c, S.e, (2.0, 2.0), a + .9, a + 1.6, TRIM)
        M.box(c, S.e, (1.0, 1.0), a + 1.6, a + 5.6, BLANK)
        for i in (-1, 1):
            for j in (-1, 1):
                q = S.w(u + i * 1.25, v + j * 1.25)
                o.lathe(M, q, [(.3, a + 1.6), (.24, a + 2.0), (.21, a + 4.9), (.34, a + 5.4)], 8 if fine else 5, TRIM, crease=.6)
                o.lathe(M, S.w(u + i * 1.35, v + j * 1.35), [(.22, a + 6.3), (.3, a + 6.7), (0, a + 7.5)], 6, TRIM, crease=1)
        M.box(c, S.e, (1.75, 1.75), a + 5.4, a + 6.3, TRIM, under=True)
        o.lathe(M, c, [(1.3, a + 6.3), (1.2, a + 6.9), (.7, a + 7.4), (.55, a + 8.0), (.8, a + 8.3), (.5, a + 8.8), (.18, a + 9.3), (.26, a + 9.6), (0, a + 10.2)], 12 if fine else 6, TRIM, crease=.7)


def _corner_tower(M, S, u, v, fine) -> None:
    """Over each corner: a plain storey with statues on its edges, three arched windows to each side over that, a heavy cornice and a rail."""
    lo, hi = 7.2, 6.1
    for W in _walls(M, S, shapely.box(u - lo, v - lo, u + lo, v + lo)):
        W.plate(shapely.box(0, R3, W.L, 29.6), 0, 0, BLANK)
        W.box(0, W.L, R3, R3 + 1.5, 0, .3, TRIM, top=.2)
        W.box(-.3, W.L + .3, 29.1, 29.7, 0, .4, TRIM)
    _deck(M, S, shapely.box(u - lo, v - lo, u + lo, v + lo), 29.65)
    for W in _walls(M, S, shapely.box(u - hi, v - hi, u + hi, v + hi)):
        xs = [W.L / 2 + 2.75 * k for k in (-1, 0, 1)]
        g = [round_(x, 1.35, 32.0, 35.6) for x in xs]
        W.plate(shapely.box(0, 29.6, W.L, 38.0).difference(shapely.union_all(g)), 0, -.6, BLANK)
        for x in xs:
            _window(W, x, 1.35, 32.0, 35.6, "", .6, fine, True, (2, 3), .22)
        for x in (.6, 1.75, W.L / 2 - 1.375, W.L / 2 + 1.375, W.L - 1.75, W.L - .6):
            W.box(x - .34, x + .34, 31.6, 37.1, 0, .24, TRIM)
        W.box(0, W.L, 31.2, 31.6, 0, .35, TRIM)
        W.box(0, W.L, 37.0, 37.5, 0, .4, TRIM)
        for x in np.arange(.4, W.L, .9) if fine else ():
            W.box(x - .22, x + .22, 37.5, 38.1, 0, 1.0, TRIM)
        W.box(-1.2, W.L + 1.2, 38.1, 38.9, -.2, 1.25, TRIM)
        with wearing(M, BLANK=(K.STONE, "#6f6758", .8), TRIM=(K.STONE, "#6f6758", WHOLE)):
            W.box(-.3, W.L + .3, 38.9, 40.3, -.4, .35, BLANK)
            for k in range(4):
                c = W.P(W.L * (k + .5) / 4, 0, .1)[::2]
                o.lathe(M, c, [(.5, S.y + 40.2), (.62, S.y + 40.6), (.35, S.y + 41.1), (0, S.y + 41.3)], 8, TRIM, crease=1)
    _deck(M, S, shapely.box(u - hi - .2, v - hi - .2, u + hi + .2, v + hi + .2), 39.6)


def _east(M, S, fine) -> None:
    """The far side: a step forward with an attic of its own, and doors at the ground."""
    att = shapely.box(88, -13, 102.6, 13)
    for W in _walls(M, S, att):
        W.plate(shapely.box(0, R3, W.L, 29.0), 0, 0, BLANK)
        W.box(-.6, W.L + .6, 28.4, 29.0, 0, .65, TRIM)
        W.box(0, W.L, R3, R3 + 1.5, 0, .3, TRIM, top=.2)
    _deck(M, S, att.buffer(.5, join_style="mitre"), 28.98)
    for s in (-1, 1):
        _stone_lantern(M, S, 100.4, s * 10.6, 29.0, fine)


def _globe(M, S, fine) -> None:
    """The dome that one walks in: ribs and rings of pale steel, scales of glass that let the air through, two ramps that wind up inside, and a cone of mirrors in the middle."""
    u, v, r = GLOBE
    c, y0, H = S.w(u, v), S.y + 24.6, 22.6
    n = 24 if fine else 16
    at = lambda t, k=0.0: ((r - k) * math.cos(t) ** .86, y0 + (H - k) * math.sin(t))  # (fuller than a half globe)
    steel, glass = (K.METAL, "#c3c8c8", 0), (K.PANE, "#a9bcc2", 0)
    with wearing(M, TRIM=(K.STONE, "#b7b3aa", WHOLE), IRON=steel, GLASS=glass):
        o.lathe(M, c, [(r + 1.0, S.y + R3), (r + 1.0, y0 - .1), (r + .7, y0 + .25), (r - 1.0, y0 + .25)], 48, TRIM, crease=.3)
        T = np.linspace(0, 1.36, 13 if fine else 7)
        for i in range(n):
            a = i * TAU / n
            w, s = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
            P = lambda q, k: (c[0] + w[0] * q[0] + s[0] * k, q[1], c[1] + w[1] * q[0] + s[1] * k)
            h = .13 if fine else .2
            for t0, t1 in zip(T, T[1:]):
                a0, a1, b0, b1 = at(t0), at(t1), at(t0, .5), at(t1, .5)
                f = (w[0] * math.cos(t0), math.sin(t0), w[1] * math.cos(t0))
                quad(M, [P(a0, -h), P(a0, h), P(a1, h), P(a1, -h)], f, IRON)
                quad(M, [P(b0, -h), P(b0, h), P(b1, h), P(b1, -h)], tuple(-x for x in f), IRON)
                for k in (-1, 1):
                    quad(M, [P(a0, k * h), P(b0, k * h), P(b1, k * h), P(a1, k * h)], (s[0] * k, 0, s[1] * k), IRON)
        rings = 17 if fine else 9
        sides = 48 if fine else 24
        for i in range(rings):
            t = .03 + 1.33 * i / (rings - 1)
            (q, h) = at(t, -.08)
            o.lathe(M, c, [(q - .14, h - .08), (q + .08, h - .08), (q + .08, h + .08), (q - .14, h + .08), (q - .14, h - .08)], sides, IRON, crease=.3)
            if i < rings - 1 and fine:  # the scales: each hangs from its ring and stands off the one under it
                t1 = t + 1.33 / (rings - 1)
                a_, b_ = at(t + (t1 - t) * .66, -.02), at(t1, .0)
                for f, l in (([a_, b_], 1), ([b_, a_], -1)):
                    o.lathe(M, c, [(p[0] - (0 if l > 0 else .02), p[1]) for p in f], sides, GLASS, crease=1)
        q, h = at(1.36)
        o.lathe(M, c, [(q + .3, h - .2), (q + .3, h + .25), (q - .4, h + .3), (q - .4, h - .2), (q + .3, h - .2)], sides, IRON, crease=.3)
        o.lathe(M, c, [(q - .3, h + 1.0), (q - .15, h + 1.0), (q - .15, h + 1.15), (q - .3, h + 1.15), (q - .3, h + 1.0)], sides, IRON, crease=.3)
        # two ramps, half a turn apart
        top, turns = 40.3 - 24.6, 1.45
        m = 72 if fine else 24
        with wearing(M, LEVEL=(K.METAL, "#aab0b0", 0)):
            for e in (0, math.pi):
                rows = []
                for i in range(m + 1):
                    k = i / m
                    h = .5 + top * k
                    t = math.asin(min(h / H, 1))
                    ro = (r) * math.cos(t) ** .86 - .9
                    a = e + turns * TAU * k
                    w = np.array([math.cos(a), math.sin(a)])
                    rows.append([(c[0] + w[0] * q, y0 + h + d, c[1] + w[1] * q) for q, d in ((ro, 0), (ro - 2.0, 0), (ro - 2.0, 1.0), (ro, -.35), (ro - 2.0, -.35))] + [w])
                for A, B in zip(rows, rows[1:]):
                    w = A[5]
                    quad(M, [A[0], A[1], B[1], B[0]], (0, 1, 0), LEVEL)
                    quad(M, [A[3], A[4], B[4], B[3]], (0, -1, 0), LEVEL)
                    quad(M, [A[0], A[3], B[3], B[0]], (w[0], 0, w[1]), IRON)
                    quad(M, [A[1], A[4], B[4], B[1]], (-w[0], 0, -w[1]), IRON)
                    rail = [(p[0], p[1] + d, p[2]) for p, d in ((A[1], .9), (B[1], .9), (B[1], 1.02), (A[1], 1.02))]
                    for k in (-1, 1):
                        quad(M, rail, (w[0] * k, 0, w[1] * k), IRON)
        # the platform on top, and the cone
        o.lathe(M, c, [(6.0, y0 + top - .3), (9.0, y0 + top - .3), (9.0, y0 + top + .1), (6.0, y0 + top + .1), (6.0, y0 + top - .3)], sides, IRON, crease=.3)
        with wearing(M, GLASS=(K.MIRROR, "#c9d2d6", 0)):
            o.lathe(M, c, [(1.3, S.y + 24.2), (1.7, S.y + 28), (2.7, S.y + 33), (4.3, S.y + 37.4), (6.4, S.y + 40.8), (6.4, S.y + 41.4), (0, S.y + 41.5)], 30, GLASS, crease=.3)


def raise_(M, S, fine: bool) -> None:
    {PARLIAMENT: _parliament, GATE: _gate, REICHSTAG: _reich}[S.style["name"]](M, S, fine)

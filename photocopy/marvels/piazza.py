"""What stands round the square of Saint Mark in Venice besides the church, its tower and the palace: the long houses of the procurators on three sides of it over open arcades, the library
that looks at the palace, the clock tower, the little hall at the foot of the bell tower, the two columns by the water and the three masts before the church.

A long front is one bay, built once and set down again and again (`_times`). Plans are the map's outlines, heights the known ones."""

from __future__ import annotations

import copy
import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, Wall, _slope, quad, wearing
from ..roofs import triangles
from .rome import _short, _tubes
from .venice import _arched, _dyed, _half, _ring

OLD, NEW, WING, BOOKS, CLOCK, HALL = "Procuratie Vecchie", "Procuratie Nuove", "Ala Napoleonica", "Biblioteca Marciana", "Torre dell'Orologio", "Loggetta del Sansovino"
LION, SAINT, MAST = "Column of Saint Mark", "Column of Saint Theodore", "Mast before Saint Mark's"

ROWS = [
    dict(name=OLD, at=(45.434410, 12.337969), front=(45.434287922, 12.337993599), way=-31.598),
    dict(name=NEW, at=(45.433487, 12.337882), front=(45.433661012, 12.338221085), way=158.717),
    dict(name=WING, at=(45.433651, 12.337174), front=(45.433680349, 12.337279229), way=-110.562),
    dict(name=BOOKS, at=(45.433424, 12.339202), front=(45.433573060, 12.339385304), way=-111.346),
    dict(name=CLOCK, at=(45.434743, 12.338946), front=(45.434713063, 12.338979876), way=-31.827),
    dict(name=HALL, at=(45.434047, 12.339192), front=(45.434084127, 12.339241538), way=-109.885),
    dict(name=LION, at=(45.4333494, 12.3399094), front=(45.4333494, 12.3399094), way=-15.7),
    dict(name=SAINT, at=(45.4332846, 12.3396562), front=(45.4332846, 12.3396562), way=-15.7),
    dict(name=MAST + ", south", at=(45.4342597, 12.3391146), front=(45.4342597, 12.3391146), way=63.7),
    dict(name=MAST + ", middle", at=(45.4343765, 12.3390323), front=(45.4343765, 12.3390323), way=63.7),
    dict(name=MAST + ", north", at=(45.4344929, 12.3389503), front=(45.4344929, 12.3389503), way=63.7),
]

WALK = 4.8  # how deep the walks behind the arcades are: people go there, so the ground that is built on begins behind them
PLANS = {
    OLD: [(WALK, 77.4), (8.3, 77.4), (8.3, 87.1), (25.4, 86.7), (25.5, 72.6), (27.8, 72.5), (27.5, 48.3), (24.7, 8.3), (25.3, -43), (21.8, -88.2), (8.2, -91.9), (WALK, -77.6)],
    NEW: [(WALK, 68.2), (6.1, 68.5), (5.9, 85.8), (34.4, 86.6), (41.9, -38.5), (31.9, -38.6), (31.6, -68.4), (27.6, -68.4), (27.5, -53.4), (16.7, -53.4), (16.7, -68.3), (WALK, -68.3)],
    WING: [(WALK, 28.4), (15.8, 33.9), (17.7, 21), (17.5, -34.8), (WALK, -34.8)],
    BOOKS: [(WALK, 37.2), (12.9, 37.2), (12.9, 10.6), (37.8, 10.3), (41.1, -37.3), (50.7, -36.9), (50.7, -44.6), (40.8, -44.7), (40.7, -42.1), (13, -42), (WALK, -42)],
    # (a string across the passage under the tower, which holds its two halves together and no more)
    CLOCK: [(.3, -12.8), (.3, -2.7), (7.4, -2.7), (7.4, 2.7), (.3, 2.7), (.3, 9.5), (8.4, 9.5), (8.43, -12.8)],
    HALL: [(.2, -7.3), (.2, 7.3), (10, 7.6), (10, -7.2)],
}


def ground(name: str) -> list:
    r = 2.3 if name in (LION, SAINT) else 1.5
    return PLANS.get(name) or [(r * math.cos(a), r * math.sin(a)) for a in np.arange(8) * math.pi / 4 + .39]


ROSE, BRONZE = "#ab7565", "#5b6052"


def wear(name: str) -> dict:
    stone, trim = {OLD: ("#cbc4b5", "#d5cec0"), NEW: ("#cfc9bb", "#d9d3c6"), WING: ("#d6d0c3", "#dfd9cd"), BOOKS: ("#d8d2c5", "#e1dbcf")}.get(name, ("#d3cdc0", "#dcd6ca"))
    w = {BLANK: (K.STONE, stone, .6), TRIM: (K.STONE, trim, 5.1), GLASS: (K.PANE, "#2a3136", 0), PITCHED: (K.TILE, "#a9674a", .24), LEVEL: (K.STONE, "#aaa396", .9), SHEET: (K.PLASTER, BRONZE, 0),
         TIMBER: (K.WOOD, "#4b3627", .3), IRON: (K.METAL, "#26231f", 0), GILT: (K.GOLD, "#d2a23c", 0)}
    if name == HALL:
        w[BLANK] = (K.PLASTER, ROSE, 0)
    return w


# ------------------------------------------------------------------------------------------------ tools of all

def _times(M, W: Wall, xs, make) -> None:
    """What `make` puts on a wall about its x = 0, once at each of `xs`."""
    m, w = K.Kit(M.wear), copy.copy(W)
    m.fine, w.M, w.plates = M.fine, m, []
    make(w)
    P, T = np.array(m.P), np.array(m.T)
    for x in xs:
        k = len(M.P)
        M.P += [tuple(q) for q in (P + (W.d[0] * x, 0, W.d[1] * x)).tolist()]
        for a in "NUKRSCGF":
            getattr(M, a).extend(getattr(m, a))
        M.T += [tuple(q) for q in (T + k).tolist()]


def _turn(W: Wall, x, z, prof, sides=8, half=False, kind=TRIM, crease=.7, **more) -> None:
    """Something turned that stands before the wall, or half of it where the rest is in the wall."""
    a = math.atan2(W.n[1], W.n[0]) - math.pi / 2
    o.lathe(W.M, W.P(x, 0, z)[::2], [(r, W.S.y + y) for r, y in prof], max(3, sides // 2) if half else sides, kind, a if half else 0.0, math.pi if half else o.TAU, crease, **more)


def _col(W: Wall, x, z, y0, y1, r, order="doric", half=True, sides=None, rich=False) -> None:
    """A column: Doric, Ionic with its two rolls, or a basket of leaves."""
    if not W.M.fine:
        W.box(x - r, x + r, y0, y1, z - (0 if half else r), z + r, TRIM)
        return
    n, c = sides or (10 if r > .25 else 8), r * {"doric": .9, "ionic": .8}.get(order, 2.2)
    back = z if half else z - 1.35 * r
    W.box(x - 1.35 * r, x + 1.35 * r, y0, y0 + .28 * r, back, z + 1.35 * r, TRIM)
    _turn(W, x, z, [(1.3 * r, y0 + .28 * r), (1.0 * r, y0 + .7 * r), (.86 * r, y1 - c)] if r < .2 else [(1.3 * r, y0 + .28 * r), (1.3 * r, y0 + .5 * r), (1.02 * r, y0 + .8 * r), (r, y0 + .82 * r), (.99 * r, y0 + (y1 - y0) * .4), (.86 * r, y1 - c)], n, half, crease=1.3)
    if order == "doric":
        _turn(W, x, z, [(.95 * r, y1 - c), (.95 * r, y1 - .8 * c), (.87 * r, y1 - .78 * c), (.88 * r, y1 - .6 * c), (1.18 * r, y1 - .35 * c)], n, half, crease=.9)
    elif order == "ionic":
        _turn(W, x, z, [(.88 * r, y1 - c), (1.12 * r, y1 - .3 * c)], n, half)
        for e in (-1, 1):  # its rolls
            W.plate(shapely.Point(x + e * .98 * r, y1 - .55 * c).buffer(.46 * r, quad_segs=2 if not rich else 3), z + 1.02 * r, z + .2 * r, TRIM)
            W.plate(shapely.Point(x + e * .98 * r, y1 - .55 * c).buffer(.2 * r, quad_segs=1), z + 1.1 * r, z + r, TRIM)
    else:
        t = y1 - c
        _turn(W, x, z, [(.95 * r, t), (.9 * r, t + .06 * c), (1.2 * r, t + .38 * c), (1.0 * r, t + .43 * c), (1.32 * r, t + .72 * c), (1.05 * r, t + .75 * c), (1.5 * r, t + .9 * c)], 8 if half else 12, half, crease=.4, **({} if half else dict(lobes=6, depth=.15)))
    W.box(x - 1.3 * r, x + 1.3 * r, y1 - .3 * min(c, r), y1, back, z + 1.3 * r, TRIM)


def _run(M, S, pts, y, profile, kind=TRIM) -> None:
    """A moulding along points of the plan, which run left to right seen from outside."""
    o.moulding(M, [S.w(*q) for q in _short(pts, False)], [(a, S.y + y + b) for a, b in profile], kind=kind)


def _cornice(M, S, pts, y, h, far, z=0.0) -> None:
    """Its top is at y."""
    p = [(z, -h), (z + far * .25, -h), (z + far * .3, -h * .62), (z + far * .85, -h * .45), (z + far * .85, -h * .2), (z + far, 0), (z - .3, .03)] if M.fine else [(z, -h), (z + far, -h * .5), (z + far, 0), (z - .3, .03)]
    _run(M, S, pts, y, p)


def _behind(W: Wall, g, z) -> None:
    """The back of a wall, for those who stand in the walk."""
    for q in shapely.get_parts(g):
        for t in triangles(shapely.geometry.polygon.orient(q, 1.0)):
            quad(W.M, [W.P(x, y, z) for x, y in t], (-W.face[0], 0, -W.face[2]), BLANK)


BALUSTER = lambda y, h: [(.08, y + .17 * h), (.08, y + .23 * h), (.05, y + .26 * h), (.095, y + .4 * h), (.09, y + .48 * h), (.042, y + .7 * h), (.045, y + .77 * h), (.08, y + .8 * h), (.08, y + .84 * h)]


def _rail(M, S, pts, y, h=1.1, z=0.0, every=4.0, step=.36, sides=4) -> None:
    """A rail on little square columns, `z` before the line of its points."""
    for p, q in zip(pts, pts[1:]):
        W = Wall(M, S, p, q)
        n = max(1, round(W.L / 14))
        for i in range(n):
            a, b = W.L * i / n, W.L * (i + 1) / n
            W.box(a, b, y, y + .17 * h, z - .16, z + .16, TRIM)
            W.box(a, b, y + .84 * h, y + h, z - .19, z + .19, TRIM)
        if not M.fine:
            W.flat(shapely.box(0, y, W.L, y + h * .9), z, TRIM)
            continue
        k = max(1, round(W.L / every))
        for i in range(k + 1):
            W.M.box(W.P(W.L * i / k, 0, z)[::2], W.d, (.24, .22), S.y + y, S.y + y + 1.03 * h, TRIM)
        m = max(1, round(W.L / step))
        _times(M, W, [W.L * (i + .5) / m for i in range(m)], lambda w: _turn(w, 0, z, [(.05, y + .17 * h), (.1, y + .38 * h), (.045, y + .66 * h), (.085, y + .84 * h)] if sides == 4 else BALUSTER(y, h), sides, crease=2 if sides == 4 else 1.0))


def _figure(M, c, y, h, way, i=0, size="f", kind=TRIM, flat=1.0) -> None:
    o.carved(M, f"{size}{i % 6}", c, y, tuple(way), (h * (-1 if i // 6 % 2 else 1), h, h * flat), kind)


def _bracket(w: Wall, y, z) -> None:
    """One of the small blocks under a great cornice: only what one sees of it."""
    P, f = w.P, w.face
    quad(w.M, [P(-.12, y, z), P(.12, y, z), P(.12, y + .2, z), P(-.12, y + .2, z)], f, TRIM)
    quad(w.M, [P(-.12, y, z), P(.12, y, z), P(.12, y, .2), P(-.12, y, .2)], (0, -1, 0), TRIM)
    for x in (-.12, .12):
        quad(w.M, [P(x, y, z), P(x, y + .2, z), P(x, y + .2, .2), P(x, y, .2)], (w.d[0] * x, 0, w.d[1] * x), TRIM)


def _head(W: Wall, x, y, z, r=.17) -> None:
    """A face on the key stone of an arch."""
    W.box(x - r * .95, x + r * .95, y - r * 1.6, y + r * 1.7, z - .2, z + r * .5, TRIM)
    _turn(W, x, z + r * .55, [(.02, y - r * 1.25), (r * .7, y - r * .7), (r * .95, y + r * .2), (r * .7, y + r), (.02, y + r * 1.3)], 6, crease=2)


def _lying(W: Wall, x, y, R, e, z, wings=False) -> None:
    """Somebody who leans on the back of an arch of radius R about (x, y), `e` to its right or left: a river god, or a victory with a wing."""
    M, h, t = W.M, 1.32 * R, -.72 * e
    k = len(M.P)
    _figure(M, (0, 0), 0, h, (0, 1), (3 if wings else 1) + (6 if e > 0 else 0), "t", TRIM, .75)
    foot, c, s = (x + e * 1.24 * R, y + .08 * R), math.cos(t), math.sin(t)
    turn = lambda a, b: (a * c + b * s, b * c - a * s)
    for i in range(k, len(M.P)):
        (a, b, f), (na, nb, nf) = M.P[i], M.N[i]
        a, b = turn(a, b)
        na, nb = turn(na, nb)
        M.P[i] = W.P(foot[0] + a, foot[1] + b, z + f)
        M.N[i] = (W.d[0] * na + W.n[0] * nf, nb, W.d[1] * na + W.n[1] * nf)
    if wings:
        g = shapely.Polygon([(x + e * a * R, y + b * R) for a, b in ((.80, 1.0), (.86, 1.26), (1.12, 1.36), (1.42, 1.2), (1.3, 1.1), (1.34, .98), (1.18, .98), (1.1, .84))])
        W.plate(g, z + .05, z - .1, TRIM)


def _cut(W: Wall, x, y, R, e, z, far) -> None:
    """For the many of the long houses only a slab in the corner between the arch and the column, `far` from the arch's middle."""
    a = sorted((x + e * .3, x + e * far))
    g = shapely.box(a[0], y + .1, a[1], y + R * 1.06).difference(shapely.Point(x, y).buffer(R * 1.05, quad_segs=6))
    W.plate(g, z, z - .1, TRIM)


def _putto(W: Wall, x, y, h, z) -> None:
    """A child that carries one end of a garland."""
    _tubes(W.M, [([(-.12, 0, 0), (-.08, .28, .05), (0, .45, 0), (0, .72, .02)], [.05, .08, .13, .1]), ([(.14, .02, 0), (.09, .28, .04), (.02, .45, 0)], [.05, .08, .1]), ([(0, .86, .03), (0, .95, .03)], [.1, .09]),
                 ([(-.36, .84, .0), (-.1, .70, .04), (.1, .70, .04), (.36, .84, 0)], [.04, .06, .06, .04])], W.P(x, 0, z)[::2], W.S.y + y, W.n, h, TRIM, 5)


def _swag(W: Wall, x0, x1, y, drop, z, r=.09) -> None:
    """A garland that hangs between two points."""
    t = np.linspace(0, 1, 5)
    p = [(-(a - .5) * (x1 - x0), -drop * 4 * a * (1 - a), 0) for a in t]
    _tubes(W.M, [(p, [r * (.45 + 2.2 * a * (1 - a)) for a in t])], W.P((x0 + x1) / 2, 0, z)[::2], W.S.y + y, W.n, 1.0, TRIM, 5)


def _pane(W: Wall, g, z, bars=(), hue="#e3ddd0") -> None:
    """Glass with bars of wood before it: (x0, x1, y0, y1)."""
    W.flat(g, z, GLASS)
    if W.M.fine:
        with wearing(W.M, TIMBER=(K.WOOD, hue, .3)):
            for b in bars:
                W.box(*b, z, z + .07, TIMBER)


def _side(M, S, p, q, y0, y1, rows=(), step=3.4, w=1.05, hue="#c8a788", frame=.14, plain=False) -> None:
    """A side of the house nobody came to see: plaster, and windows (foot, head) with a sill and shutters."""
    W = Wall(M, S, p, q)
    with wearing(M, BLANK=(K.PLASTER, hue, 0)):
        W.flat(shapely.box(0, y0, W.L, y1), 0, BLANK)
    n = int((W.L - 1.2) / step)

    def one(v):
        for a, b in rows:
            v.flat(shapely.box(-w / 2, a, w / 2, b), .03, GLASS)
            if M.fine and not plain:
                v.box(-w / 2 - frame, w / 2 + frame, a - .16, a, 0, .16, TRIM)
                v.box(-w / 2 - frame, w / 2 + frame, b, b + .18, 0, .1, TRIM)
                with wearing(v.M, TIMBER=(K.WOOD, "#51604e", .3)):
                    for e in (-1, 1):
                        v.box(*sorted((e * w / 2, e * (w / 2 + .5))), a, b, 0, .07, TIMBER)
    if n > 0 and rows:
        _times(M, W, [W.L / 2 + (i - (n - 1) / 2) * step for i in range(n)], one)


def _block(M, S, pts, y0, y1, hue, rows=(), step=3.4, bare=(), lid=LEVEL) -> None:
    """A lower part of a house; `bare`: which of its sides lie in other parts."""
    for i, (p, q) in enumerate(zip(pts, pts[1:] + pts[:1])):
        if i not in bare:
            _side(M, S, p, q, y0, y1, rows, step, hue=hue)
    if lid is not None:
        M.level([S.w(*q) for q in pts], S.y + y1, lid)


def _hip(M, S, u0, u1, v0, v1, y0, y1, ends=(1, 1), over=0.0) -> None:
    """A roof with its ridge along v; `ends`: whether it slopes there too."""
    m, h = (u0 + u1) / 2, (u1 - u0) / 2
    a, b = v0 + h * ends[0], v1 - h * ends[1]
    n = max(1, round((v1 - v0) / 30))
    for s, u in ((1, u0), (-1, u1)):
        for i in range(n):
            k, l = i / n, (i + 1) / n
            _slope(M, S, [((u, v0 + (v1 - v0) * k), y0), ((u, v0 + (v1 - v0) * l), y0), ((m, a + (b - a) * l), y1), ((m, a + (b - a) * k), y1)])
    for e, v, r in ((ends[0], v0, a), (ends[1], v1, b)):
        if e:
            _slope(M, S, [((u0, v), y0), ((u1, v), y0), ((m, r), y1)])
        else:
            o.pane(M, [(*(q := S.w(u, v))[:1], S.y + y, q[1]) for u, y in ((u0, y0), (u1, y0), (m, y1))], BLANK, (*(c := S.w(m, (v0 + v1) / 2))[:1], S.y + y0, c[1]))


def _chimneys(M, S, spots, y, h=2.6) -> None:
    """The Venetian kind, wide at the top like a bell upside down."""
    for u, v in spots:
        c = S.w(u, v)
        with wearing(M, TRIM=(K.PLASTER, "#bd8f74", 0)):
            M.box(c, S.e, (.38, .38), S.y + y - 1.5, S.y + y + h * .6, TRIM)
            o.lathe(M, c, [(.4, S.y + y + h * .6), (.85, S.y + y + h), (.5, S.y + y + h + .1)], 8, TRIM)


FRONTS = ["#3a3c3a", "#5e4430", "#36473d", "#76674a", "#573630"]  # what the shops' doors are painted


def _walk(M, S, p, q, n, step, x0, high, fine, deep=WALK, wide=2.2, vault=True) -> None:
    """What lies behind an arcade: a floor, a ceiling with a beam at every pier, and a row of shops."""
    W = Wall(M, S, p, q)
    V = Wall(M, S, p, q)
    V.a = V.a - V.n * deep
    with wearing(M, BLANK=(K.PLASTER, "#c5b79f", 0)):
        for i in range(m := max(1, round(W.L / 14))):
            a, b = W.L * i / m, W.L * (i + 1) / m
            quad(M, [W.P(a, .06, .1), W.P(b, .06, .1), W.P(b, .06, -deep), W.P(a, .06, -deep)], (0, 1, 0), LEVEL)
            quad(M, [W.P(a, high, -.5), W.P(b, high, -.5), W.P(b, high, -deep), W.P(a, high, -deep)], (0, -1, 0), BLANK)
        g = shapely.box(-step / 2, -.6, step / 2, high)
        door, lamp = shapely.box(-wide / 2, 0, wide / 2, min(3.3, high - 1.4)), shapely.box(-wide / 2, min(3.3, high - 1.4) + .25, wide / 2, high - .55)

        def shop(v, hue):
            t = door.bounds[3]
            v.plate(g.difference(door.union(lamp)), 0, -.3, BLANK)
            v.flat(door, -.28, GLASS)
            v.flat(lamp, -.28, GLASS)
            if not fine:
                return
            with wearing(v.M, TIMBER=(K.WOOD, hue, .3)):
                for a, b, c, d in ((-wide / 2, -wide / 2 + .12, 0, t), (wide / 2 - .12, wide / 2, 0, t), (-wide / 2, wide / 2, 0, .45), (-wide / 2, wide / 2, t - .3, t), (.18, .3, 0, t), (wide / 2 - .3, wide / 2 - .2, .4, t)):
                    v.box(a, b, c, d, -.28, -.16, TIMBER)
                v.box(-wide / 2 - .1, wide / 2 + .1, t, t + .25, -.2, .06, TIMBER)
            v.box(-step / 2, -wide / 2 - .15, 0, .9, 0, .05, TRIM)
            v.box(wide / 2 + .15, step / 2, 0, .9, 0, .05, TRIM)

        for k, hue in enumerate(FRONTS if fine else FRONTS[:1]):
            _times(M, V, [x0 + (i + .5) * step for i in range(n) if not fine or i * 7 % 5 == k], lambda v: shop(v, hue))
        for a, b in ((0, x0), (x0 + n * step, W.L)):
            if b - a > .02:
                V.flat(shapely.box(a, -.6, b, high), 0, BLANK)
        if fine and vault:
            def beam(v):
                v.box(-.28, .28, high - .5, high, 0, deep - .6, TRIM)
                v.box(-.3, .3, 0, high - .5, 0, .12, TRIM)
                v.box(-.38, .38, high - .75, high - .5, 0, .3, TRIM)
                v.box(-.38, .38, high - .75, high - .5, deep - .95, deep - .6, TRIM)
            _times(M, V, [x0 + i * step for i in range(n + 1)], beam)


# ------------------------------------------------------------------------------------------------ the old houses, on the north side

LOW, ONE, TWO, TOP = 5.45, 10.2, 14.8, 16.55  # the ledges on the arcade, on the first floor and on the second, and of the frieze


def _old(M, S, fine) -> None:
    n, L = 50, 155.0
    s = L / n
    W = Wall(M, S, (0, -77.5), (0, 77.5))
    arch = _arched(0, 2.3, -9, 4.75, 7 if fine else 3)
    pier = shapely.box(-s / 2, S.low, s / 2, LOW).difference(arch)

    def bay(w):
        w.plate(pier, 0, -.8, BLANK)
        _behind(w, pier, -.8)
        if fine:
            w.plate(_ring(0, 3.6, 1.15, 1.42, 7), .07, 0, TRIM)
            w.box(-.16, .16, 4.55, 5.1, 0, .16, TRIM)
            for e in (-1, 1):  # the pier's cap and its foot
                x0, x1 = sorted((e * 1.09, e * s / 2))
                w.box(x0, x1, 3.36, 3.6, -.86, .12, TRIM)
                w.box(x0, x1, 0, .4, -.86, .07, TRIM)
        for y0, y1 in ((LOW, ONE), (ONE, TWO)):
            wins = [_arched(e * s / 4, .98, y0 + .85, y1 - .95, 4 if fine else 2) for e in (-1, 1)]
            if fine:
                w.plate(shapely.box(-s / 2, y0, s / 2, y1).difference(shapely.union_all(wins)), 0, -.36, BLANK)
            else:
                w.flat(shapely.box(-s / 2, y0, s / 2, y1), 0, BLANK)
            for e, g in zip((-1, 1), wins):
                x, a, b = e * s / 4, y0 + .85, y1 - .95
                _pane(w, g, -.34 if fine else .03, [(x - .03, x + .03, a, b), (x - .49, x + .49, b - .52, b - .46), (x - .49, x + .49, (a + b) / 2 - .4, (a + b) / 2 - .35), (x - .49, x - .42, a, b - .5), (x + .42, x + .49, a, b - .5)])
                if fine:
                    w.plate(_ring(x, b - .49, .49, .62, 4), .09, 0, TRIM)
                    w.box(x - .56, x + .56, a - .14, a, 0, .15, TRIM)
                    for k in (-1, 1):  # flat strips that the arches spring from
                        w.box(*sorted((x + k * .49, x + k * .62)), a, b - .49, 0, .07, TRIM)
            for x in (-s / 4 * 2, 0):
                _col(w, x, .04, y0 + .3, y1 - .55, .15, "corinthian", sides=10)
                if fine:
                    w.box(x - .24, x + .24, y0, y0 + .3, 0, .3, TRIM)
        eyes = [shapely.Point(e * s / 4, TWO + .72).buffer(.33, quad_segs=3) for e in (-1, 1)]
        if fine:
            w.plate(shapely.box(-s / 2, TWO, s / 2, TOP - .3).difference(shapely.union_all(eyes)), 0, -.3, BLANK)
            for g in eyes:
                w.flat(g, -.28, GLASS)
                w.plate(g.buffer(.11, quad_segs=2).difference(g), .06, 0, TRIM)
        else:
            w.flat(shapely.box(-s / 2, TWO, s / 2, TOP - .3), 0, BLANK)
            for g in eyes:
                w.flat(g, .03, GLASS)
        # what crowns it: stones cut out like shields, and vases between them
        for e in (-1, 1):
            x = e * s / 4
            cut = shapely.Polygon([(x + a, TOP + b) for a, b in ([(-.45, 0), (.45, 0), (.45, .22), (.3, .36), (.3, .75), (.45, .92), (.42, 1.15), (.2, 1.22), (.1, 1.42), (0, 1.75), (-.1, 1.42), (-.2, 1.22), (-.42, 1.15), (-.45, .92), (-.3, .75), (-.3, .36), (-.45, .22)]
                                                                  if fine else [(-.45, 0), (.45, 0), (.4, 1.1), (0, 1.75), (-.4, 1.1)])])
            w.plate(cut, -.1, -.42, TRIM)
            _behind(w, cut, -.42)
            if fine:
                _turn(w, x, -.26, [(.03, TOP + 1.7), (.13, TOP + 1.84), (.11, TOP + 1.95), (0, TOP + 2.03)], 6, crease=2)
                for a in (x + s / 4,):
                    w.box(a - .16, a + .16, TOP, TOP + .3, -.42, -.1, TRIM)
                    _turn(w, a, -.26, [(.09, TOP + .3), (.21, TOP + .62), (.2, TOP + .78), (.08, TOP + .9), (.12, TOP + 1.0), (0, TOP + 1.2)], 6, crease=1)

    _times(M, W, [s * (i + .5) for i in range(n)], bay)
    if fine:  # white curtains are drawn behind some of the windows
        with wearing(M, BLANK=(K.PLASTER, "#c4beb0", 0)):
            for y0, y1, a, b in ((LOW, ONE, 7, 3), (ONE, TWO, 5, 1)):
                _times(M, W, [s / 4 + s / 2 * i for i in range(2 * n) if (i * i + 3 * i) % 11 in (a, b, 4)], lambda w: w.flat(_arched(0, .84, y0 + .9, y1 - 1.02, 5), -.325, BLANK))
    _col(W, L - .02, .04, LOW + .3, ONE - .55, .15, "corinthian", sides=10)
    _col(W, L - .02, .04, ONE + .3, TWO - .55, .15, "corinthian", sides=10)
    line = [(0, -77.5), (0, 77.5)]
    _cornice(M, S, line, LOW, .42, .36)
    for y in (ONE, TWO):
        _run(M, S, line, y, [(0, -.55), (.2, -.55), (.2, -.36), (.23, -.34), (.23, -.2), (.42, -.08), (.42, 0), (-.05, .02)] if fine else [(0, -.55), (.4, -.1), (.4, 0), (0, .02)])
    _cornice(M, S, line, TOP, .42, .5)
    _walk(M, S, *line, n, s, 0, 5.0, fine)
    # behind
    M.level([S.w(*q) for q in ((-.1, -77.5), (-.1, 77.5), (1.4, 77.5), (1.4, -77.5))], S.y + TOP - .01, LEVEL)
    hue = "#c9a486"
    rows = ((2, 4), (6.6, 8.6), (10.8, 12.7))
    out = [(8.3, 77.5), (8.3, 87.1), (25.4, 86.7), (25.5, 72.6), (27.8, 72.5), (27.5, 48.3), (24.7, 8.3), (25.3, -43), (21.8, -88.2), (8.2, -91.9), (4.95, -77.6)]
    for p, q in zip(out, out[1:]):
        _side(M, S, p, q, S.low, 14.6, rows, 3.6, hue=hue)
    _side(M, S, (0, 77.5), (12.6, 77.5), LOW, TOP - .35, ((11, 13),), 3.6, hue=hue)
    _side(M, S, (12.6, -77.5), (0, -77.5), LOW, TOP - .35, ((11, 13),), 3.6, hue=hue)
    _side(M, S, (12.6, 77.5), (12.6, -77.5), 14.4, TOP, (), hue=hue)
    _hip(M, S, 1.2, 12.9, -77.5, 77.5, TOP - .1, 19.7, (0, 0))
    M.level([S.w(*q) for q in [(12.5, 77.5), *out[:10], (8.2, -91.9), (4, -77.6), (12.5, -77.5)]], S.y + 14.6, LEVEL)
    for v0, v1, u1, y in ((-88, -62, 22.4, 16.8), (-60, -44, 24.4, 18), (-41, -14, 24.6, 17.2), (-10, 10, 24.4, 17.8), (13, 44, 24.8, 17), (49, 71, 26.8, 18), (73, 86.4, 25.2, 17.2)):
        for a in ([(12.8, v0), (12.8, v1), (u1, v1), (u1, v0)],):
            for p, q in zip(a, a[1:] + a[:1]):
                _side(M, S, p, q, 14.4, 15.2, (), hue=hue)
        _hip(M, S, 12.7, u1 + .2, v0 - .2, v1 + .2, 15.2, y + .6)
    _chimneys(M, S, [(9.8, v) for v in range(-70, 75, 13)] + [(16, v) for v in range(-80, 85, 17)], 18.6)


# ------------------------------------------------------------------------------------------------ the library's order, which the new houses go on with

BASE, DORIC, IONIC = .35, 7.15, 14.0  # the plinth; the ledge over the arcade; and that over the first floor of the new houses
CROWN = 16.1  # and of the library


def _bay(w: Wall, s, top, rich, fine, face=0.0) -> None:
    """A bay of two storeys: an open arch between Doric half columns, and an arched window on small columns between Ionic ones. `top`: the upper ledge. Everything that lies between two columns' middles, and the left one."""
    R, h = 1.16, s / 2
    crown = 5.05
    arch = _arched(0, 2 * R, -9, crown, 7 if fine else 3)
    pier = shapely.box(-h, w.S.low, h, 5.85).difference(arch)
    w.plate(pier, 0, -.95, BLANK)
    _behind(w, pier, -.95)
    r = .33
    if fine:
        spring = crown - R
        w.plate(_ring(0, spring, R, R + .27, 7), .09, 0, TRIM)
        _head(w, 0, crown + .1, .12, .2)
        for e in (-1, 1):
            x0, x1 = sorted((e * (R - .07), e * h))
            w.box(x0, x1, spring - .26, spring, -1.02, .13, TRIM)
            w.box(x0, x1, 0, BASE, -1.0, .1, TRIM)
            if rich:
                _lying(w, 0, spring + .05, R + .2, e, .06)
            else:
                _cut(w, 0, spring, R + .2, e, .05, h - .44)
        w.box(-h - .46, -h + .46, 0, BASE + .1, 0, .5, TRIM)
        # the frieze of the lower order: blocks with two grooves, and shields between them
        for x in (-h, -s / 6, s / 6):
            for k in (-.15, 0, .15):
                w.box(x + k - .055, x + k + .055, 6.2, 6.72, .24, .34, TRIM)
            w.box(x - .24, x + .24, 6.72, 6.78, .24, .36, TRIM)
        for i, x in enumerate((-s / 3, 0, s / 3)):
            w.plate(shapely.Point(x, 6.46).buffer(.2, quad_segs=2) if i % 2 == 0 else shapely.box(x - .2, 6.3, x + .2, 6.58), .31, .24, TRIM)
    _col(w, -h, .06, BASE + (.1 if fine else 0), 5.85, r, sides=12)
    # the upper floor
    e0, spring = top - (2.55 if rich else 1.5), 11.25
    y0, r1, R1 = DORIC + 1.1, .3, .9 if rich else .86
    hole = shapely.union_all([shapely.box(-R1 - .32, DORIC + .1, R1 + .32, spring - .28), _half(0, spring - .01, R1, 7 if fine else 3), shapely.box(-R1, spring - .3, R1, spring)])
    wall = shapely.box(-h, DORIC, h, e0)
    if fine:
        w.plate(wall.difference(hole), 0, -.75, BLANK)
        _pane(w, hole, -.73, [(-.035, .035, y0, spring + R1), (-R1, R1, spring - .3, spring - .18), (-R1, -R1 + .08, y0, spring), (R1 - .08, R1, y0, spring), (-R1, R1, 9.7, 9.76)], "#8b7a63")
        w.plate(_ring(0, spring, R1, R1 + .24, 7), .1, 0, TRIM)
        _head(w, 0, spring + R1 + .1, .12, .17)
        for e in (-1, 1):
            if rich:
                _lying(w, 0, spring + .05, R1 + .18, e, .06, True)
            for z in (-.08,):
                _col(w, e * (R1 + .15), z, y0, spring - .26, .125, "doric", False, 8)
            w.box(*sorted((e * (R1 - .03), e * (h - r1 + .05))), spring - .26, spring, -.7, .13, TRIM)
        # a rail before the window
        w.box(-h + .36, h - .36, y0 - .16, y0, -.24, .2, TRIM)
        w.box(-h + .36, h - .36, DORIC, DORIC + .18, -.24, .16, TRIM)
        for x in np.linspace(-1.0, 1.0, 7):
            _turn(w, float(x), -.02, [(.055, DORIC + .18), (.1, DORIC + .4), (.045, DORIC + .7), (.08, y0 - .16)], 4, crease=2)
        w.box(-h - .42, -h + .42, DORIC, y0, 0, .44, TRIM)
        w.box(-h - .46, -h + .46, y0 - .14, y0, 0, .5, TRIM)
    else:
        w.flat(wall, 0, BLANK)
        w.flat(_arched(0, 2 * R1, y0, spring + R1, 3), .03, GLASS)
    _col(w, -h, .06, y0 if fine else DORIC, e0, r1, "ionic", sides=12, rich=True)
    if rich:
        lo, hi = e0 + .5, top - .52
        eye = shapely.affinity.scale(shapely.Point(0, (lo + hi) / 2).buffer(1, quad_segs=3 if fine else 1), .36, .5)
        if fine:
            w.plate(shapely.box(-h, e0, h, top - .4).difference(eye), .2, -.1, TRIM)
            w.flat(eye, -.08, GLASS)
            w.plate(shapely.affinity.scale(eye, 1.35, 1.25).difference(eye), .28, .2, TRIM)
            for e in (-1, 1):
                _putto(w, e * .98, lo + .06, .95, .3)
                _swag(w, *sorted((e * .45, e * .85)), hi - .15, .35, .3, .1)
                _swag(w, *sorted((e * 1.15, e * h)), hi - .15, .5, .32, .16)
        else:
            w.flat(shapely.box(-h, e0, h, top - .4), .2, TRIM)
            w.flat(eye, .23, GLASS)
    else:
        w.flat(shapely.box(-h, e0, h, top - .2), .2, TRIM)


def _orders(M, S, p, q, n, top, rich, fine, ends=(0, 0), line=None) -> tuple[Wall, float, float]:
    """A whole front of such bays with its ledges; `ends`: whether it turns a corner there, and has a pier of its own."""
    W = Wall(M, S, p, q)
    m = .68
    x0 = m * ends[0]
    s = (W.L - m * sum(ends)) / n
    _times(M, W, [x0 + s * (i + .5) for i in range(n)], lambda w: _bay(w, s, top, rich, fine))
    e0 = top - (2.55 if rich else 1.5)
    x = x0 + s * n  # the last column
    _col(W, x, .06, BASE, 5.85, .33, sides=12)
    _col(W, x, .06, DORIC + 1.1, e0, .3, "ionic", sides=12, rich=True)
    W.box(x - .42, x + min(.42, W.L - x + .3), DORIC, DORIC + 1.1, 0, .44, TRIM)
    for a, b in ((0, x0), (x0 + s * n, W.L)):
        if b - a > .05:
            W.plate(shapely.box(a, S.low, b, e0), 0, -.95, BLANK)
            W.flat(shapely.box(a, e0, b, top - .4), .2, TRIM)
            for k in (-.15, 0, .15):
                t = (a + b) / 2
                W.box(t + k - .055, t + k + .055, 6.2, 6.72, .24, .34, TRIM)
    if line is None:
        line = [p, q]
    if line:
        _ledges(M, S, line, top, rich, fine)
    if fine:
        _times(M, W, [.25 + .5 * i for i in range(int(W.L / .5))], lambda w: _bracket(w, top - .44, .8))
    return W, x0, s


def _ledges(M, S, line, top, rich, fine) -> None:
    e0 = top - (2.55 if rich else 1.5)
    _run(M, S, line, 5.85, [(0, 0), (.36, 0), (.36, .3), (.24, .34), (.24, .9), (0, .92)] if fine else [(0, 0), (.3, 0), (.3, .93), (0, .93)])
    _cornice(M, S, line, DORIC, .4, .62, .24)
    _run(M, S, line, e0, [(0, 0), (.36, 0), (.36, .2), (.4, .22), (.4, .42), (.2, .5)] if fine else [(0, 0), (.4, 0), (.2, .5)])
    _cornice(M, S, line, top, .52, .8, .2)


def _new(M, S, fine) -> None:
    n, TOPS = 36, 20.4
    a, b = (0, -68.35), (0, 68.15)
    W, x0, s = _orders(M, S, a, b, n, IONIC, False, fine)
    h = s / 2

    def third(w, how):
        y0, e0 = IONIC + .95, TOPS - 1.35
        a, b, t = y0 + .15, y0 + 2.75, .62
        win = shapely.box(-t, a, t, b)
        w.box(-h - .4, -h + .4, IONIC, y0, 0, .4, TRIM)
        _col(w, -h, .06, y0, e0, .27, "corinthian", sides=12)
        if not fine:
            w.flat(shapely.box(-h, IONIC, h, TOPS - .4), 0, BLANK)
            w.flat(win, .03, GLASS)
            w.box(-.95, .95, b + .3, b + .6, 0, .4, TRIM)
            return
        w.plate(shapely.box(-h, IONIC, h, TOPS - .3).difference(win), 0, -.4, BLANK)
        _pane(w, win, -.38, [(-.035, .035, a, b), (-t, t, a + 1.75, a + 1.82), (-t, -t + .07, a, b), (t - .07, t, a, b), (-t, t, b - .07, b)], "#8b7a63")
        w.plate(win.buffer(.14, join_style="mitre").difference(win), .1, 0, TRIM)
        w.box(-1.08, 1.08, IONIC, a - .12, 0, .2, TRIM)
        w.box(-1.12, 1.12, a - .12, a, 0, .4, TRIM)
        for e in (-1, 1):
            w.box(*sorted((e * .79, e * 1.01)), a, b - .1, 0, .17, TRIM)
            w.box(*sorted((e * .76, e * 1.04)), b - .1, b + .12, 0, .22, TRIM)
        w.box(-1.1, 1.1, b + .12, b + .42, 0, .3, TRIM)
        y = b + .42
        w.box(-1.2, 1.2, y, y + .1, 0, .42, TRIM)
        g = shapely.Polygon([(-1.2, y + .1), (1.2, y + .1), (0, y + .72)]) if how else shapely.Polygon([(1.2 * math.sin(k) / math.sin(1.0), y + .1 + .62 * (math.cos(k) - math.cos(1.0)) / (1 - math.cos(1.0))) for k in np.linspace(-1, 1, 9)])
        w.plate(g.difference(inner := g.buffer(-.12, join_style="mitre")), .42, 0, TRIM)
        w.flat(inner, .16, TRIM)
        for e in (-1, 1):  # panels beside it, and a festoon over it
            w.box(*sorted((e * 1.24, e * (h - .34))), a + .3, b - .2, 0, .04, TRIM)
    xs = [x0 + s * (i + .5) for i in range(n)]
    for how in (0, 1):
        _times(M, W, xs[how::2], lambda w: third(w, how))
    _col(W, x0 + s * n - .1, .06, IONIC + .95, TOPS - 1.35, .27, "corinthian", sides=12)
    line = [a, b]
    _run(M, S, line, TOPS - 1.35, [(0, 0), (.34, 0), (.34, .4), (.24, .44), (.24, .9), (0, .92)] if fine else [(0, 0), (.3, 0), (.3, .9), (0, .9)])
    _cornice(M, S, line, TOPS, .46, .75, .2)
    if fine:
        _times(M, W, [.25 + .5 * i for i in range(int(W.L / .5))], lambda w: _bracket(w, TOPS - .4, .75))
    _walk(M, S, a, b, n, s, x0, 5.8, fine)
    hue, rows = "#d0b592", ((2.2, 4.4), (8.6, 11), (15.4, 17.4))
    D = 16.7
    _side(M, S, (D, -68.35), (WALK, -68.35), S.low, 5.9, (), hue=hue)  # (the walk goes on into the library's)
    _side(M, S, (D, -68.35), (0, -68.35), 5.8, TOPS - .3, ((17, 18.8),), 4, hue=hue)
    _side(M, S, (0, 68.15), (D, 68.15), IONIC, TOPS - .3, ((17, 18.8),), 4, hue=hue)
    _side(M, S, (D, 68.15), (D, -68.35), S.low, TOPS - .1, rows, 3.8, hue=hue, plain=True)
    _hip(M, S, -.2, D + .4, -68.5, 68.3, TOPS, 24.4)
    # wings between the courts, and the long house on the gardens behind them
    for v0, v1 in ((-53.4, -41.6), (-23.6, -15.0), (-4.4, 3.8), (14.5, 22.4), (33.0, 41.6), (51.8, 60.4)):
        _side(M, S, (D, v1), (28, v1), S.low, 18.4, rows, 3.5, hue=hue, plain=True)
        _side(M, S, (28, v0), (D, v0), S.low, 18.4, rows, 3.5, hue=hue, plain=True)
        _slope(M, S, [((D, v0 - .2), 18.4), ((D, (v0 + v1) / 2), 20.6), ((32, (v0 + v1) / 2), 20.6), ((32, v0 - .2), 18.4)])
        _slope(M, S, [((D, v1 + .2), 18.4), ((D, (v0 + v1) / 2), 20.6), ((32, (v0 + v1) / 2), 20.6), ((32, v1 + .2), 18.4)])
    back = [(27.6, -38.5), (27.5, 74), (6.1, 68.4), (5.9, 85.8), (34.4, 86.6), (41.9, -38.5)]
    _side(M, S, back[1], back[0], S.low, 18.4, rows, 3.5, hue=hue, plain=True)
    _side(M, S, (6.1, 68.4), (5.9, 85.8), S.low, 18.4, rows, 3.5, hue=hue)
    _side(M, S, (5.9, 85.8), (34.4, 86.6), S.low, 18.4, rows, 3.5, hue=hue)
    _side(M, S, (34.4, 86.6), (41.9, -38.5), S.low, 18.4, rows, 3.7, hue="#d8cfbd")
    _side(M, S, (41.9, -38.5), (27.6, -38.5), S.low, 18.4, rows, 3.7, hue="#d8cfbd")
    _run(M, S, [(34.4, 86.6), (41.9, -38.5)], 18.4, [(0, -.5), (.5, -.1), (.5, 0), (-.2, .03)])
    M.level([S.w(*q) for q in ((D, 68.2), (6.1, 68.4), (5.9, 85.8), (34.4, 86.6), (34.6, 74), (27.5, 74), (D, 74))], S.y + 18.4, LEVEL)
    ridge = lambda v: 34.5 - (v - 24) * .03
    for s0, s1 in (((27.4, 74), (27.5, -38.5)), ((41.9 - 112.5 * .0599 - .2, 74), (42.2, -38.5))):
        _slope(M, S, [(s0, 18.4), (s1, 18.4), ((ridge(-38.5), -38.5), 22.4), ((ridge(74), 74), 22.4)])
    for v, (c, d) in ((74, (27.4, 35.0)), (-38.5, (27.5, 42.2))):
        o.pane(M, [(*(k := S.w(u, v))[:1], S.y + y, k[1]) for u, y in ((c, 18.4), (d, 18.4), (ridge(v), 22.4))], BLANK, (*(k := S.w(33, 20))[:1], S.y + 18, k[1]))
    _block(M, S, [(27.6, -68.4), (27.6, -38.5), (31.9, -38.5), (31.6, -68.4)], S.low, 12, hue, ((2.2, 4.4), (8, 10)))
    _chimneys(M, S, [(13, v) for v in range(-60, 65, 14)] + [(3.6, v) for v in range(-52, 60, 21)], 22.2)


def _wing(M, S, fine) -> None:
    """What closes the square's west end: the same two floors again, and over them, instead of a third, a wall with reliefs and a row of people in stone."""
    n = 15
    a, b = (0, -28.75), (0, 28.75)
    W, x0, s = _orders(M, S, a, b, n, IONIC, False, fine)
    h, T = s / 2, 17.5

    def attic(w):
        w.flat(shapely.box(-h, IONIC, h, T - .3), 0, BLANK)
        w.box(-h - .42, -h + .42, IONIC, T - .3, 0, .2, TRIM)
        w.plate((g := shapely.box(-h + .62, IONIC + .55, h - .62, T - .75)).difference(g.buffer(-.12, join_style="mitre")), .1, 0, TRIM)
        if fine:
            for i, x in enumerate((-.75, 0, .75)):
                _figure(M=w.M, c=w.P(x, 0, .03)[::2], y=S.y + IONIC + .7, h=1.75, way=w.n, i=i + 1, size="t", flat=.55)
    _times(M, W, [x0 + s * (i + .5) for i in range(n)], attic)
    W.box(W.L - .42, W.L, IONIC, T - .3, 0, .2, TRIM)
    _cornice(M, S, [a, b], T, .4, .5)
    for i in range(n + 1):
        x = min(max(x0 + s * i, .5), W.L - .5)
        c = W.P(x, 0, -.35)[::2]
        M.box(c, W.d, (.42, .42), S.y + T - .1, S.y + T + .55, TRIM)
        if fine:
            _figure(M, c, S.y + T + .55, 2.5, W.n, i * 5 % 12, "t")
    _walk(M, S, a, b, n, s, x0, 5.8, fine)
    hue, rows = "#d6c8ad", ((2.2, 4.4), (8.6, 11.2), (14.2, 15.6))
    _side(M, S, (17.7, 28.4), (17.5, -34.8), S.low, 16.8, rows, 3.7, hue=hue)
    _side(M, S, (0, 28.75), (1, 33.7), 5, 16.8, (), hue=hue)
    _turns(M, S)
    _side(M, S, (1, 33.7), (15.8, 33.9), S.low, 16.8, (), hue=hue)
    _side(M, S, (15.8, 33.9), (17.7, 28.4), S.low, 16.8, (), hue=hue)
    _side(M, S, (17.5, -34.8), (0, -34.8), S.low, 16.8, rows, 3.7, hue=hue)
    _side(M, S, (0, -34.8), (0, -28.7), IONIC, 16.8, (), hue=hue)
    M.level([S.w(*q) for q in ((-.1, -34.8), (-.1, 28.75), (1, 33.7), (15.8, 33.9), (17.7, 28.4), (17.5, -34.8))], S.y + 16.8, LEVEL)
    _hip(M, S, 1.6, 17.7, -34.6, 29, 16.9, 20.6)


def _turns(M, S) -> None:
    """The two corners in which its walk meets those of the long houses."""
    P = lambda u, v, y: (*(q := S.w(u, v))[:1], S.y + y, q[1])
    with wearing(M, BLANK=(K.PLASTER, "#c5b79f", 0)):
        for spots, high, walls in ((((.1, 28.7), (1.0, 33.7), (WALK, 28.7)), 5.0, (((WALK, 28.7), (1.0, 33.7)),)),
                                   (((.1, -28.7), (WALK, -28.7), (WALK, -33.55), (.1, -33.55)), 5.8, (((0, -33.55), (WALK, -33.55)), ((WALK, -33.55), (WALK, -28.7))))):
            quad(M, [P(*q, .06) for q in spots], (0, 1, 0), LEVEL)
            quad(M, [P(*q, high) for q in spots], (0, -1, 0), BLANK)
            for p, q in walls:
                W = Wall(M, S, p, q)
                W.flat(shapely.box(0, S.low, W.L, high), 0, BLANK)
        quad(M, [P(0, 28.7, 5), P(WALK, 28.7, 5), P(WALK, 28.7, 5.85), P(0, 28.7, 5.85)], tuple(np.array(P(0, 0, 0)) - P(0, 9, 0)), BLANK)


def _library(M, S, fine) -> None:
    n = 21
    East = _orders(M, S, (0, -42.0), (0, 42.0), n, CROWN, True, fine, (1, 1), ())
    North = _orders(M, S, (0, 42.0), (13.0, 42.0), 3, CROWN, True, fine, (1, 1), ())
    South = _orders(M, S, (13.0, -42.0), (0, -42.0), 3, CROWN, True, fine, (1, 1), ())
    _ledges(M, S, [(13.0, -42.0), (0, -42.0), (0, 42.0), (13.0, 42.0)], CROWN, True, fine)
    for v in (-42.0, 42.0):
        M.box(S.w(-.05, v + math.copysign(.05, v)), S.e, (.15, .15), S.y + CROWN - 2.4, S.y + CROWN - .2, TRIM)
    corners = [(0, -42.0), (0, 42.0)]
    for W, x0, s in (East, North, South):
        k = round((W.L - 2 * x0) / s)
        xs = [x0 + s * i for i in range(k + 1)]
        spots = xs if W is East[0] else xs[1:] if W is North[0] else xs[:-1]
        for i, x in enumerate(spots):
            if W is East[0] and i in (0, len(xs) - 1):
                continue
            c = W.P(x, 0, .1)[::2]
            M.box(c, W.d, (.36, .36), S.y + CROWN, S.y + CROWN + 1.35, TRIM)
            if fine:
                _figure(M, c, S.y + CROWN + 1.35, 2.35, W.n, (i * 5 + len(xs)) % 12)
    for u, v in corners:  # an obelisk on each corner
        c = S.w(u + .1, v - math.copysign(.1, v))
        M.box(c, S.e, (.5, .5), S.y + CROWN, S.y + CROWN + 1.6, TRIM)
        for p in o.square(c, S.e, .22):
            o.lathe(M, p, [(.05, S.y + CROWN + 1.6), (.13, S.y + CROWN + 1.73), (.04, S.y + CROWN + 1.86)], 6, TRIM, crease=2)
        M.box(c, S.e, (.4, .4), S.y + CROWN + 1.85, S.y + CROWN + 2.0, TRIM, under=True)
        o.lathe(M, c, [(.5, S.y + CROWN + 2.0), (.2, S.y + CROWN + 5.6), (0, S.y + CROWN + 5.95)], 4, TRIM, start=math.atan2(S.e[1], S.e[0]) + math.pi / 4, crease=.1)
        _turn(East[0], 42 + v, 0, [(.02, CROWN + 5.8), (.16, CROWN + 6.02), (.02, CROWN + 6.24)], 8, crease=2)
    _rail(M, S, [(.1, -41.4), (.1, 41.4)], CROWN + .02, 1.2, 0, East[2])
    _rail(M, S, [(.6, 41.9), (13, 41.9)], CROWN + .02, 1.2, 0, North[2])
    _rail(M, S, [(13, -41.9), (.6, -41.9)], CROWN + .02, 1.2, 0, South[2])
    # the walk turns two corners
    x0, s = East[1:]
    _walk(M, S, (0, -42), (0, 37.2), 19, s, x0, 5.8, fine)
    _walk(M, S, (WALK, 42), (13, 42), 2, North[2], .0, 5.8, fine, vault=False)
    for y, up in ((.06, 1), (5.8, -1)):
        with wearing(M, BLANK=(K.PLASTER, "#c5b79f", 0)):
            quad(M, [(*(c := S.w(*q))[:1], S.y + y, c[1]) for q in ((.3, 37.1), (.3, 41.7), (WALK, 41.7), (WALK, 37.1))], (0, up, 0), LEVEL if up > 0 else BLANK)
    M.level([S.w(*q) for q in ((-.1, -42.1), (-.1, 42.1), (13, 42.1), (13, -42.1))], S.y + CROWN, LEVEL)
    hue, rows = "#cdbfa6", ((2.2, 4.2), (8.4, 10.8), (12.4, 14))
    _side(M, S, (13, 37.2), (13, 10.4), S.low, 5.9, rows[:1], 3.8, hue=hue)
    _side(M, S, (13, 42.0), (13, 10.4), 5.8, CROWN, rows[1:], 3.8, hue=hue)
    _side(M, S, (13, 10.4), (13, -42), 13.6, CROWN, (), hue=hue)
    _hip(M, S, 1.5, 12.6, -40.6, 40.6, CROWN + .02, 19.4)
    # the mint beside it, rough blocks to the water, round a court with a roof of glass
    Z = Wall(M, S, (40.7, -42.05), (13.0, -42.05))
    k = 9
    z = Z.L / k

    def coin(w):
        arch = _arched(0, 1.9, -9, 4.3, 5 if fine else 3)
        low = shapely.box(-z / 2, S.low, z / 2, 5.4)
        w.plate(low.difference(arch), .15, -.7, BLANK)
        w.flat(arch.intersection(shapely.box(-2, S.low, 2, 9)), -.65, GLASS)
        for y0, y1 in ((5.4, 10.8), (10.8, 16.0)):
            win = shapely.box(-.62, y0 + 1.1, .62, y0 + 3.6)
            w.plate(shapely.box(-z / 2, y0, z / 2, y1).difference(win), 0, -.45, BLANK)
            _pane(w, win, -.43, [(-.03, .03, y0 + 1.1, y0 + 3.6)], "#6b5a45")
            w.box(-1.0, 1.0, y0 + 3.75, y0 + 4.15, 0, .4, TRIM)
            for x in (-z / 2 + .42, z / 2 - .42):
                _col(w, x, .08, y0 + .4, y1 - .75, .27, sides=10)
                if fine:
                    for y in np.arange(y0 + 1.0, y1 - 1.5, 1.0):  # rings of rough stone round the shafts
                        _turn(w, x, .08, [(.27, y), (.35, y + .03), (.35, y + .5), (.27, y + .53)], 10, True, BLANK, crease=.4)
            if fine:
                for e in (-1, 1):
                    for y in np.arange(y0 + 1.1, y0 + 3.5, .5):
                        w.box(*sorted((e * .62, e * 1.0)), y, y + .42, 0, .16, BLANK)
        if fine:
            for y in np.arange(.2, 5.0, .8):
                for e in (-1, 1):
                    w.box(*sorted((e * 1.0, e * (z / 2 - .02))), y, y + .7, .15, .24, BLANK)
    with wearing(M, BLANK=(K.STONE, "#cfc8b9", .55)):
        _times(M, Z, [z * (i + .5) for i in range(k)], coin)
        for y in (5.4, 10.8, 16.0):
            _run(M, S, [(40.7, -42.05), (13.0, -42.05)], y, [(0, -.75), (.3, -.75), (.3, -.35), (.65, -.12), (.65, 0), (-.3, .03)])
        _block(M, S, [(40.8, -44.7), (40.8, -36.9), (50.7, -36.9), (50.7, -44.6)], S.low, 6, hue, ((2, 4),))
    for p, q in (((13, 10.4), (37.8, 10.3)), ((37.8, 10.3), (40.7, -42.05))):
        _side(M, S, p, q, S.low, 16, rows, 3.8, hue=hue)
    M.level([S.w(*q) for q in ((13, 10.4), (37.8, 10.3), (40.7, -42.05), (13, -42.05))], S.y + 16.0, LEVEL)
    for u0, u1, v0, v1, y in ((14, 38.6, -41.4, -17.6, 18.6), (13.6, 37.4, -14, 9.6, 17.6)):
        _hip(M, S, u0, u1, v0, v1, 16.05, y)
    with wearing(M, PITCHED=(K.PANE, "#7f9299", 0)):
        _hip(M, S, 18, 32, -11, 7, 17.0, 20)
        for p, q in zip(c := [(18, -11), (18, 7), (32, 7), (32, -11)], c[1:] + c[:1]):
            _side(M, S, p, q, 16.0, 17.0, (), hue=hue)


# ------------------------------------------------------------------------------------------------ the clock tower

BLUE, STAR = "#26406e", "#d9ac48"


def _tower(M, S, fine) -> None:
    r, deep = 4.27, 8.3
    W = Wall(M, S, (0, -r), (0, r))
    X = r
    arch = _arched(X, 4.3, -9, 6.5, 10 if fine else 4)
    A, B, C, D = 7.6, 14.0, 17.7, 22.7  # the ledges over the gate, the clock, the Madonna and the lion
    with wearing(M, BLANK=(K.MARBLE, "#d3cdc1", 1.4)):
        W.plate(shapely.box(0, S.low, 2 * r, A).difference(arch), 0, -.6, BLANK)
    # the way through
    out = np.asarray(_arched(X, 4.3, 0, 6.5, 8 if fine else 4).exterior.coords)
    with wearing(M, BLANK=(K.PLASTER, "#bfae92", 0)):
        for (x0, y0), (x1, y1) in zip(out, out[1:]):
            if max(y0, y1) > .01:
                quad(M, [W.P(x0, y0, -.6), W.P(x1, y1, -.6), W.P(x1, y1, -deep), W.P(x0, y0, -deep)], tuple(np.array(W.P(X, 3, 0)) - W.P((x0 + x1) / 2, (y0 + y1) / 2, 0)), BLANK)
    N = Wall(M, S, (deep, r), (deep, -r))
    with wearing(M, BLANK=(K.PLASTER, "#c9ad8c", 0)):
        N.plate(shapely.box(0, S.low, 2 * r, D).difference(arch), 0, -.3, BLANK)
        for y in (9.5, 14.5, 18.5):
            for x in (2, 6.5):
                N.flat(shapely.box(x - .5, y, x + .5, y + 1.9), .03, GLASS)
        for p, q in (((0, r), (deep, r)), ((deep, -r), (0, -r))):
            V = Wall(M, S, p, q)
            V.flat(shapely.box(0, S.low, deep, D), 0, BLANK)
            if p[0] == 0:
                V.box(0, .7, A, D, 0, .12, TRIM)
            else:
                V.box(deep - .7, deep, A, D, 0, .12, TRIM)
    if fine:
        W.plate(_ring(X, 4.35, 2.15, 2.6, 10), .16, 0, TRIM)
        _head(W, X, 6.75, .2, .24)
        for e in (-1, 1):
            _turn(W, X + e * 2.85, .1, [(.02, 6.1), (.42, 6.1)], 10)
            W.plate(shapely.Point(X + e * 2.95, 6.0).buffer(.38, quad_segs=4), .1, 0, TRIM)
            W.box(*sorted((X + e * 2.15, X + e * 2.7)), 4.05, 4.35, -.6, .22, TRIM)
    for e in (-1, 1):
        for x in (3.72, 2.62):
            _col(W, X + e * x, .42, .5, 6.55, .26, "corinthian", False, 12)
            W.box(X + e * x - .4, X + e * x + .4, 0, .5, 0, .84, TRIM)
        W.box(*sorted((X + e * 2.2, X + e * r)), 6.55, 6.95, 0, .8, TRIM)
    round_ = [(.6, -r), (0, -r), (0, r), (.6, r)]
    _run(M, S, round_, 6.9, [(0, 0), (.3, .02), (.3, .3), (.0, .32)])
    _cornice(M, S, round_, A, .4, .85)
    # corner strips up the tower
    for y0, y1 in ((A, B), (B, C), (C, D)):
        for e in (-1, 1):
            W.box(*sorted((X + e * (r - .85), X + e * r)), y0, y1 - .3, 0, .28, TRIM)
            if fine:
                W.box(*sorted((X + e * (r - .7), X + e * (r - .15))), y0 + .5, y1 - 1.1, .28, .33, TRIM)
                W.box(*sorted((X + e * (r - .95), X + e * r)), y1 - .75, y1 - .3, 0, .4, TRIM)
        _cornice(M, S, round_, y1, .42, .55)
        with wearing(M, BLANK=(K.MARBLE, "#cbc5b9", 1.4)):
            W.flat(shapely.box(0, y0, 2 * r, y1), 0, BLANK)
    _dial(W, X, (A + B) / 2 + .02, 2.72, fine)
    # the Madonna before her niche, on a balcony that swells out, and the two blue tablets that turn to say the time
    y = B
    if fine:
        with wearing(M, BLANK=(K.PLASTER, BLUE, 0)):
            for e in (-1, 1):
                g = shapely.box(X + e * 2.22 - .82, y + .55, X + e * 2.22 + .82, C - .75)
                W.flat(g, .06, BLANK)
                W.plate(g.buffer(.2, join_style="mitre").difference(g), .18, 0, TRIM)
                _signs(W, X + e * 2.22, (y + .55 + C - .75) / 2, .95, "VII" if e < 0 else "35", .08)
        g = _arched(X, 1.5, y + .35, C - .55, 8)
        with wearing(M, BLANK=(K.PLASTER, "#a8812f", 0)):
            W.flat(g, .05, BLANK)
        W.plate(g.buffer(.22, quad_segs=2).difference(g).intersection(shapely.box(0, y, 9, C)), .3, 0, TRIM)
        c = W.P(X, 0, .45)[::2]
        _figure(M, c, S.y + y + .45, 2.0, W.n, 2, "f", GILT)
        _tubes(M, [([(-.12, .62, .2), (-.12, .74, .2)], [.07, .06]), ([(-.12, .84, .2), (-.12, .88, .2)], [.05, .045])], c, S.y + y + .45, W.n, 2.0, GILT, 7)
        with wearing(M, BLANK=(K.PLASTER, STAR, 0)):
            W.plate(shapely.Point(X, y + 2.35).buffer(.5, quad_segs=4).difference(shapely.Point(X, y + 2.35).buffer(.38, quad_segs=4)), .12, .05, BLANK)
    a = np.linspace(0, math.pi, 9)
    lip = shapely.Polygon([(X - 2.1 * math.cos(t), .4 + .95 * math.sin(t)) for t in a] + [(X + 2.1, 0), (X - 2.1, 0)])
    p = [W.P(x, 0, z)[::2] for x, z in lip.exterior.coords[:-1]]
    o.slab(M, p, S.y + y - .25, S.y + y + .12, TRIM)
    M.level(p, S.y + y - .25, TRIM, up=False)
    if fine:
        rim = [(X - 2.0 * math.cos(t), .35 + .9 * math.sin(t)) for t in np.linspace(0, math.pi, 21)]
        for x, z in rim:
            _turn(W, x, z, [(.04, y + .12), (.07, y + .3), (.035, y + .6)], 5, crease=2)
        for (x0, z0), (x1, z1) in zip(rim, rim[1:]):
            for q0, q1, up in ((.07, .07, 0), (-.07, -.07, 0), (-.07, .07, 1)):
                P = lambda x, z, k, h: W.P(x + (x - X) / 2.4 * k, y + h, z + .35 * k)
                quad(M, [P(x0, z0, q0, .6), P(x1, z1, q0, .6), P(x1, z1, q1, .72), P(x0, z0, q1, .72)] if not up else [P(x0, z0, q0, .72), P(x1, z1, q0, .72), P(x1, z1, q1, .72), P(x0, z0, q1, .72)],
                     (0, 1, 0) if up else tuple(np.sign(q0) * (np.array(W.P((x0 + x1) / 2, 0, (z0 + z1) / 2)) - W.P(X, 0, -.2))), TRIM)
    # the lion before the stars
    g = shapely.box(X - r + 1.0, C + .3, X + r - 1.0, D - .75)
    with wearing(M, BLANK=(K.PLASTER, BLUE, 0)):
        W.flat(g, .05, BLANK)
    W.plate(g.buffer(.15, join_style="mitre").difference(g), .22, 0, TRIM)
    if fine:
        with wearing(M, BLANK=(K.PLASTER, STAR, 0)):
            for i in range(13):
                for j in range(9):
                    x, y = X - 3.1 + i * .5 + (j % 2) * .25, C + .62 + j * .43
                    if x < X + 3.15:
                        W.flat(shapely.Polygon([(x + (.1 if k % 2 == 0 else .042) * math.sin(k * math.pi / 5), y + (.1 if k % 2 == 0 else .042) * math.cos(k * math.pi / 5)) for k in range(10)]), .07, BLANK)
    W.box(X - 2.6, X + 2.75, C, C + .62, 0, .95, TRIM)
    _lion(M, W.P(X + .1, 0, .5)[::2], S.y + C + .62, 2.35, W.d * -1, TRIM, fine)
    _cornice(M, S, [(deep, -r), (0, -r), (0, r), (deep, r)], D + .35, .5, .8)
    # the terrace, the bell and the two who strike it
    T = D + .35
    M.level([S.w(*q) for q in ((0, -r), (0, r), (deep, r), (deep, -r))], S.y + T, LEVEL)
    _rail(M, S, [(deep, -r + .1), (.1, -r + .1), (.1, r - .1), (deep, r - .1), (deep - .1, r - .1), (deep - .1, -r + .1)], T + .02, 1.05, 0, 2.8, .4)
    c = S.w(2.7, 0)
    B = T + .75  # (high enough to be seen over the rail from the square)
    M.box(c, S.e, (.95, .95), S.y + T, S.y + B + .7, TRIM)
    with wearing(M, SHEET=(K.PLASTER, "#59614f", 0)):
        o.lathe(M, c, [(.98, S.y + B + 1.0), (1.02, S.y + B + 1.12), (.8, S.y + B + 1.4), (.66, S.y + B + 2.0), (.58, S.y + B + 2.3), (.3, S.y + B + 2.5), (.1, S.y + B + 2.55)], 20 if fine else 8, SHEET, crease=.8)
        o.lathe(M, c, [(.1, S.y + B + .7), (.12, S.y + B + 1.1), (.98, S.y + B + 1.0)], 8, SHEET)
    o.lathe(M, c, [(.07, S.y + B + 2.5), (.06, S.y + B + 3.3)], 6, IRON)
    _turn(W, X, -2.7, [(.02, B + 3.2), (.2, B + 3.42), (.02, B + 3.64)], 8, kind=GILT, crease=2)
    o.lathe(M, c, [(.05, S.y + B + 3.6), (.03, S.y + B + 4.2), (0, S.y + B + 4.25)], 5, GILT)
    with wearing(M, SHEET=(K.PLASTER, "#3e443a", 0)):
        for e in (-1, 1):
            q = S.w(2.5, e * 2.05)
            M.box(q, S.e, (.45, .45), S.y + T, S.y + T + 1.05, TRIM)
            _moor(M, S, q, S.y + T + 1.05, 2.65, e, fine)
    _wings_of(M, S, fine, r)


def _dial(W: Wall, x, y, R, fine) -> None:
    """The clock of hours, moon and signs: a ring of marble with twenty-four numbers, round a blue enamelled disc with gold on it."""
    M = W.M
    n = 12 if fine else 4
    disc = lambda r: shapely.Point(x, y).buffer(r, quad_segs=n)
    ring = lambda a, b, z, k=BLANK, back=.0: W.plate(disc(b).difference(disc(a)), z, back, k)
    sq = shapely.box(x - R - .22, y - R - .22, x + R + .22, y + R + .22)
    with wearing(M, BLANK=(K.PLASTER, "#8a5b48", 0)):  # porphyry in the corners
        W.flat(sq, .04, BLANK)
    W.plate(sq.buffer(.12, join_style="mitre").difference(sq), .3, 0, TRIM)
    ring(R * .80, R, .22, TRIM, .04)
    with wearing(M, BLANK=(K.PLASTER, BLUE, 0)):
        W.flat(disc(R * .80), .08, BLANK)
    with wearing(M, BLANK=(K.PLASTER, STAR, 0)):
        for a, b, z in ((.965, .995, .25), (.785, .815, .25), (.60, .625, .12), (.40, .425, .13)):
            ring(R * a, R * b, z, BLANK, z - .04)
        with wearing(M, BLANK=(K.PLASTER, "#c39a78", 0)):
            W.flat(disc(R * .2), .15, BLANK)
        if not fine:
            return
        for e in (-1, 1):
            for f in (-1, 1):
                W.plate(shapely.Point(x + e * R * .86, y + f * R * .86).buffer(.24, quad_segs=3), .1, .04, BLANK)
        nums = ["I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "VIIII", "X", "XI", "XII"] * 2
        for i in range(24):
            t = (i + 1) * o.TAU / 24 + math.pi / 2  # (its first hour lies on the right)
            _signs(W, x, y, .34, nums[i], .235, IRON, (R * .89, t))
        for i in range(12):  # the signs of the sky, as well as one sees them from below: a figure in gold in each twelfth
            t = (i + .5) * o.TAU / 12
            at = lambda r, s: (x + r * math.sin(s), y + r * math.cos(s))
            c = shapely.Point(at(R * .705, t))
            blob = shapely.union_all([shapely.affinity.scale(c.buffer(.17, quad_segs=2), 1.25, .7), shapely.Point(at(R * .755, t + .05)).buffer(.08, quad_segs=2), shapely.LineString([at(R * .65, t - .1), at(R * .7, t), at(R * .65, t + .1)]).buffer(.03, quad_segs=1)])
            W.flat(shapely.affinity.rotate(blob, -math.degrees(t) + i * 40, origin=c), .11, BLANK)
            p, q = at(R * .62, i * o.TAU / 12), at(R * .79, i * o.TAU / 12)
            W.flat(shapely.LineString([p, q]).buffer(.018, cap_style="flat"), .11, BLANK)
        rng = np.random.default_rng(5)
        for i in range(56):  # and stars
            r, t = R * math.sqrt(rng.uniform(.06, .145) if i < 26 else rng.uniform(.19, .345)), rng.uniform(0, o.TAU)
            W.flat(shapely.Point(x + r * math.sin(t), y + r * math.cos(t)).buffer(.045, quad_segs=1), .12, BLANK)
        # the hand, with a sun on it
        t = 10.2 / 24 * o.TAU + math.pi / 2
        put = lambda q: [(x + a * math.cos(t) + b * math.sin(t), y - a * math.sin(t) + b * math.cos(t)) for a, b in q]
        W.plate(shapely.Polygon(put([(-.07, 0), (.07, 0), (.04, R * .8), (0, R * .93), (-.04, R * .8)])), .29, .24, BLANK)
        sun = put([((.3 if k % 2 else .17) * math.cos(k * math.pi / 12), R * .5 + (.3 if k % 2 else .17) * math.sin(k * math.pi / 12)) for k in range(24)])
        W.plate(shapely.Polygon(sun), .33, .28, BLANK)


def _signs(W: Wall, x, y, h, text, z, kind=GILT, ring=None) -> None:
    """Numbers, h high, about (x, y); or on a ring about it, (how far out, at what angle), their heads outward."""
    X = x
    strokes = {"3": [[(0, .85), (.18, 1), (.4, .95), (.45, .75), (.2, .53), (.48, .32), (.4, .06), (.18, 0), (0, .14)]], "5": [[(.46, 1), (.08, 1), (.04, .55), (.3, .62), (.48, .35), (.36, .05), (.14, 0), (0, .12)]]}
    glyphs, w = [], 0.0
    for ch in text:
        g = strokes.get(ch) or {"I": [[(0, 0), (0, 1)]], "V": [[(0, 1), (.3, 0), (.6, 1)]], "X": [[(0, 0), (.6, 1)], [(0, 1), (.6, 0)]]}[ch]
        wide = {"I": 0}.get(ch, .5)
        glyphs += [np.array(q, float) + (w, 0) for q in g]
        w += wide + .26
    w -= .26
    k = min(1.0, 1.5 / max(w, .1))
    for g in glyphs:
        q = (g - (w / 2, .5)) * (h * k, h)
        if ring:
            r, t = ring
            q = np.column_stack([r * math.sin(t) + q[:, 0] * math.cos(t) + q[:, 1] * math.sin(t), r * math.cos(t) - q[:, 0] * math.sin(t) + q[:, 1] * math.cos(t)])
        W.flat(shapely.LineString(q + (X, y)).buffer(h * .07, cap_style="flat", join_style="mitre"), z, kind)


def _lion(M, c, y, h, way, kind, fine=True, wing=1.0) -> None:
    """The winged lion as it walks along `way`, one paw on a book: h to the top of its head."""
    k = 8 if fine else 4
    body = [([(0, .56, -.62), (0, .60, -.45), (0, .58, -.1), (0, .60, .25), (0, .68, .42)], [(.08, .1), (.17, .2), (.155, .17), (.18, .22), (.13, .18)]),
            ([(0, .66, .32), (0, .78, .45), (0, .86, .52)], [(.2, .24), (.23, .25), (.16, .19)]),  # the mane
            ([(0, .87, .50), (0, .87, .62), (0, .83, .74)], [(.12, .14), (.11, .12), (.07, .075)]),
            ([(.11, .55, .34), (.12, .32, .36), (.12, .08, .34), (.12, .03, .42)], [.1, .07, .055, .07]), ([(-.11, .55, .36), (-.12, .42, .58), (-.12, .26, .66), (-.12, .21, .74)], [.1, .07, .055, .07]),
            ([(.11, .52, -.45), (.12, .32, -.36), (.12, .18, -.52), (.12, .03, -.46), (.12, .03, -.38)], [(.1, .15), .09, .055, .05, .065]), ([(-.11, .52, -.45), (-.12, .32, -.52), (-.12, .18, -.70), (-.12, .03, -.66), (-.12, .03, -.58)], [(.1, .15), .09, .055, .05, .065]),
            ([(0, .60, -.62), (0, .5, -.80), (0, .3, -.86), (0, .22, -.98), (0, .34, -1.04)], [.035, .03, .028, .035, .05])]
    if fine:
        body += [([(e * .09, .98, .5), (e * .1, 1.03, .51)], [.035, .015]) for e in (-1, 1)]
        for i in range(9):  # locks
            t = i * o.TAU / 9
            body.append(([(.15 * math.cos(t), .82 + .15 * math.sin(t), .54), (.24 * math.cos(t), .76 + .22 * math.sin(t), .42), (.22 * math.cos(t), .68 + .2 * math.sin(t), .26)], [.05, .06, .02]))
    _tubes(M, body, c, y, way, h, kind, k)
    f = np.array(way, float) / math.hypot(*way)
    g = np.array([-f[1], f[0]])
    P = lambda a, b, z: (c[0] + (g[0] * a + f[0] * z) * h, y + b * h, c[1] + (g[1] * a + f[1] * z) * h)
    for e in (-1, 1):  # wings: long feathers one over the other, up and back
        for i in range(n := 6 if fine else 2):
            a = math.radians(168 - i * (13 if fine else 40))
            L, wd = (.95 - .07 * i) * wing, .075 if fine else .2
            r0, d, s = np.array([.2 - .02 * i, .70]), np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
            q = [r0 - s * wd * .7, r0 + s * wd * .7, r0 + d * L * .8 + s * wd, r0 + d * L, r0 + d * L * .85 - s * wd]
            x = lambda p, o_: e * (.17 + .012 * i + .12 * (p[1] - .6) + o_)
            for o_, m in ((.018, 1), (-.018, -1)):
                quad(M, [P(x(p, o_), p[1], p[0]) for p in q], (g[0] * e * m, -.1 * m, g[1] * e * m), kind)
    cb = np.array(c) + f * .7 * h - g * .12 * h
    M.box((float(cb[0]), float(cb[1])), (float(f[0]), float(f[1])), (.17 * h, .13 * h), y, y + .15 * h, kind)


def _moor(M, S, c, y, h, e, fine) -> None:
    """One of the two in bronze with a sheepskin round his loins, who swings a hammer at the bell."""
    a = S.w(2.7, 0)
    way = np.array(a) - np.array(c)  # to the bell
    way = way / np.hypot(*way)
    f = -S.e * .75 + way * .66
    side = 1 if (np.array([-f[1], f[0]]) @ way) > 0 else -1
    x = lambda v: v * side
    parts = [([(.1, .02, .06), (.1, .03, -.02), (.09, .26, .02), (.07, .48, 0)], [.03, .035, .045, .062]), ([(-.1, .02, .1), (-.1, .03, .02), (-.08, .26, .04), (-.07, .48, 0)], [.03, .035, .045, .062]),
             ([(0, .40, 0), (0, .47, 0), (0, .56, 0), (0, .68, .01), (0, .79, 0), (0, .84, 0)], [(.11, .1), (.125, .1), (.09, .075), (.12, .085), (.125, .07), (.05, .05)]),
             ([(0, .84, .01), (0, .90, .02), (0, .965, .02)], [.045, .065, .05]), ([(0, .86, .07), (0, .82, .08)], [.045, .02]),
             ([(x(-.12), .78, 0), (x(-.16), .68, .1), (x(.02), .70, .22)], [.045, .036, .03]), ([(x(.12), .78, 0), (x(.2), .70, .1), (x(.12), .72, .22)], [.045, .036, .03]),
             ([(x(-.25), .66, .24), (x(.1), .71, .24), (x(.46), .76, .20)], [.012, .012, .012]), ([(x(.45), .68, .2), (x(.45), .84, .2)], [.045, .045])]
    _tubes(M, parts, c, y, f, h, SHEET, 8 if fine else 4)


def _wings_of(M, S, fine, r) -> None:
    """The houses to both sides of the clock tower: columns below, two floors of tall windows, and a set-back floor behind a rail."""
    ys = (5.2, 10.0, 14.4)
    for v0, v1, n in ((-12.85, -r, 4), (r, 9.65, 3)):
        W = Wall(M, S, (.25, v0), (.25, v1))
        s = W.L / n
        W.flat(shapely.box(0, 4.3, W.L, ys[0]), 0, BLANK)
        W.box(0, W.L, 4.15, 4.35, -.6, .1, TRIM)
        B = Wall(M, S, (2.6, v0), (2.6, v1))
        with wearing(M, BLANK=(K.PLASTER, "#b5a68d", 0)):
            B.flat(shapely.box(0, S.low, B.L, 4.3), 0, BLANK)
            quad(M, [W.P(0, 4.2, 0), W.P(W.L, 4.2, 0), W.P(W.L, 4.2, -2.35), W.P(0, 4.2, -2.35)], (0, -1, 0), BLANK)
            for i in range(n):
                g = shapely.box(s * i + .35, .3, s * (i + 1) - .35, 3.4)
                B.flat(g, .03, GLASS)
                B.plate(g.buffer(.14, join_style="mitre").difference(g), .1, 0, TIMBER)
        for i in range(n + 1):
            x = min(max(s * i, .3), W.L - .3)
            _col(W, x, -.3, .3, 4.15, .22, "corinthian", False, 10)
            W.box(x - .32, x + .32, 0, .3, -.62, .02, TRIM)
        for y0, y1 in zip(ys, ys[1:]):
            wins = [_arched(s * (i + .5), 1.0, y0 + .8, y1 - 1.0, 5) for i in range(n)]
            W.plate(shapely.box(0, y0, W.L, y1).difference(shapely.union_all(wins)), 0, -.36, BLANK)
            for i, g in enumerate(wins):
                x = s * (i + .5)
                _pane(W, g, -.34, [(x - .03, x + .03, y0 + .8, y1 - 1.0), (x - .5, x + .5, y1 - 1.55, y1 - 1.49)])
                if fine:
                    W.plate(_ring(x, y1 - 1.5, .5, .66, 5), .1, 0, TRIM)
                    W.box(x - .7, x + .7, y0 + .62, y0 + .8, 0, .2, TRIM)
            for i in range(n + 1):
                x = min(max(s * i, .2), W.L - .2)
                W.box(x - .17, x + .17, y0 + .25, y1 - .85, 0, .12, TRIM)
                W.box(x - .23, x + .23, y1 - .85, y1 - .6, 0, .18, TRIM)
        for y in ys:
            _cornice(M, S, [(.25, v0), (.25, v1)], y, .5, .45)
        _rail(M, S, [(.35, v0), (.35, v1)], ys[2] + .02, 1.0, 0, 3)
        M.level([S.w(*q) for q in ((.1, v0), (.1, v1), (8.4, v1), (8.4, v0))], S.y + ys[2], LEVEL)
        _side(M, S, (3.2, v0), (3.2, v1), ys[2], 17.8, ((15.4, 17.1),), 2.1, hue="#cdb291")
        _side(M, S, (8.4, v1), (8.4, v0), S.low, 17.8, ((6, 8), (10.8, 12.6), (15.4, 17.1)), 3, hue="#c9a486")
        e = v0 if v0 < 0 else v1
        for p, q in ((((.25, e), (8.4, e)),) if e > 0 else (((8.4, e), (.25, e)),)):
            _side(M, S, p, q, S.low, ys[2], (), hue="#cfc9bb")
            _side(M, S, *(((3.2, e), (8.4, e)) if e > 0 else ((8.4, e), (3.2, e))), ys[2], 17.8, (), hue="#cdb291")
        _slope(M, S, [((2.9, v0), 17.8), ((2.9, v1), 17.8), ((8.5, v1), 19.4), ((8.5, v0), 19.4)])
        _side(M, S, (8.4, v1), (8.4, v0), 17.8, 19.3, (), hue="#c9a486")
        for v in (v0, v1):
            o.pane(M, [(*(q := S.w(u, v))[:1], S.y + y, q[1]) for u, y in ((3.2, 17.8), (8.4, 17.8), (8.4, 19.35))], BLANK, (*(q := S.w(6, (v0 + v1) / 2))[:1], S.y + 18, q[1]))


# ------------------------------------------------------------------------------------------------ the little hall at the foot of the bell tower

def _hall(M, S, fine) -> None:
    F, U, V = .55, 4.9, 7.45  # its floor, how far back its front stands, half its breadth
    red, white, green, wine = (K.PLASTER, ROSE, 0), (K.MARBLE, "#ded8cd", 1.2), "#5d7263", "#7e4a42"
    o.slab(M, [S.w(*q) for q in ((0, -7.5), (0, 7.5), (U + .5, 7.6), (U + .5, -7.4))], S.y + S.low, S.y + F, TRIM, LEVEL)
    for i in range(3):
        M.box(S.w(-.15 - .32 * i, 0), S.e, (.32 + .16, 1.5), S.y + S.low, S.y + F - .16 * (i + 1) + .02 * i, TRIM)
    for a, b in ((-7.35, -1.35), (1.35, 7.35)):
        _rail(M, S, [(.25, a), (.25, b)], F, 1.0, 0, 2.0, .3, 6)
    _rail(M, S, [(U, -7.25), (.25, -7.25)], F, 1.0, 0, 2.3, .3, 6)
    _rail(M, S, [(.25, 7.35), (U, 7.35)], F, 1.0, 0, 2.3, .3, 6)
    if fine:  # the gates of bronze
        G = Wall(M, S, (.25, -1.1), (.25, 1.1))
        for k in range(12):
            G.box(k * .2 - .02, k * .2 + .02, F, F + 1.15 + .25 * math.sin(k / 11 * math.pi), -.03, .03, SHEET)
        for y in (.1, .6, 1.05):
            G.box(0, 2.2, F + y, F + y + .06, -.04, .04, SHEET)
    W = Wall(M, S, (U, -V), (U, V))
    X = lambda v: v + V
    H = 5.75
    arches, pairs = (-4.33, 0, 4.33), (-6.5, -2.17, 2.17, 6.5)
    holes = [_arched(X(v), 2.3, -9, 4.95, 9 if fine else 4) for v in arches]
    with wearing(M, BLANK=red):
        W.plate(shapely.box(0, S.low, 2 * V, H).difference(shapely.union_all(holes)), 0, -.9, BLANK)
    for v, g in zip(arches, holes):
        x = X(v)
        _pane(W, g.intersection(shapely.box(0, F, 99, 9)), -.88)
        with wearing(M, TIMBER=(K.PLASTER, "#4a4a38", 0)):
            for a, b, c, d in ((-1.15, -1.02, F, 3.8), (1.02, 1.15, F, 3.8), (-.06, .06, F, 3.8), (-1.15, 1.15, 3.68, 3.86), (-1.15, 1.15, F, F + .9)) + (((-.6, -.55, F, 3.8), (.55, .6, F, 3.8), (-1.15, 1.15, 2.4, 2.46), (-.03, .03, 3.8, 4.95)) if fine else ()):
                W.box(x + a, x + b, c, d, -.88, -.76, TIMBER)
        W.plate(_ring(x, 3.8, 1.15, 1.45, 9 if fine else 4), .12, 0, TRIM)
        for e in (-1, 1):
            W.box(*sorted((x + e * 1.12, x + e * 1.42)), F, 3.6, 0, .1, TRIM)
            W.box(*sorted((x + e * 1.08, x + e * 1.5)), 3.6, 3.82, -.9, .2, TRIM)
            if fine:
                _lying(W, x, 3.8, 1.3, e, .06, True)
        if fine:
            _head(W, x, 5.05, .14, .16)
    for j, v in enumerate(pairs):
        x = X(v)
        W.box(x - .96, x + .96, F, F + 1.0, 0, .95, TRIM)
        W.box(x - 1.0, x + 1.0, F + .9, F + 1.05, 0, 1.0, TRIM)
        with wearing(M, BLANK=(K.PLASTER, green if j % 3 else wine, 0)):
            W.box(x - .7, x + .7, F + .25, F + .75, .95, .98, BLANK)
        for e in (-1, 1):
            n = len(M.C)
            c = W.P(x + e * .7, 0, .62)[::2]
            o.lathe(M, c, [(.2, S.y + F + 1.2), (.2, S.y + 3.0), (.17, S.y + 4.85)], 14 if fine else 6, TRIM)
            _dyed(M, n, ("#cfc7ba", green, "#cfc7ba", wine)[(j + (e > 0)) % 4])
            if fine:
                _turn(W, x + e * .7, .62, [(.29, F + 1.05), (.29, F + 1.13), (.22, F + 1.2)], 12)
                o.lathe(M, c, [(.18, S.y + 4.82), (.18, S.y + 4.87), (.26, S.y + 5.08), (.2, S.y + 5.11), (.31, S.y + 5.3)], 16, TRIM, crease=.5, lobes=8, depth=.2)
            W.box(x + e * .7 - .3, x + e * .7 + .3, 5.28, 5.4, .3, .94, TRIM)
            W.box(*sorted((x + e * .95, x + e * .55)), F + 1.05, 5.3, 0, .1, TRIM)
        g = _arched(x, .78, F + 1.35, 4.5, 6)
        with wearing(M, BLANK=(K.PLASTER, "#77766d", 0)):
            W.flat(g, .02, BLANK)
        W.plate(g.buffer(.1, quad_segs=2).difference(g), .16, 0, TRIM)
        if fine:
            _figure(M, W.P(x, 0, .26)[::2], S.y + F + 1.4, 1.75, W.n, j + 1, "f", SHEET)
        W.box(x - .4, x + .4, F + 1.2, F + 1.4, 0, .5, TRIM)
        # what they carry steps out over them
        W.box(x - 1.02, x + 1.02, 5.4, 5.7, 0, .95, TRIM)
        W.box(x - 1.02, x + 1.02, 5.7, 6.05, 0, .9, BLANK)
        W.box(x - 1.12, x + 1.12, 6.05, 6.3, 0, 1.15, TRIM)
        with wearing(M, BLANK=white):
            W.box(x - .98, x + .98, 6.3, 8.0, 0, .82, BLANK)
        if fine:
            for e in (-.42, .42):
                _figure(M, W.P(x + e, 0, .84)[::2], S.y + 6.5, 1.35, W.n, j * 2 + (e > 0), "t", TRIM, .5)
        W.box(x - 1.05, x + 1.05, 8.0, 8.22, 0, .98, TRIM)
    round_ = [(10, -V), (U, -V), (U, V), (10, V)]
    _run(M, S, round_, 5.4, [(0, 0), (.2, 0), (.2, .3), (0, .32)])
    _cornice(M, S, round_, 6.3, .28, .4)
    with wearing(M, BLANK=white):
        W.flat(shapely.box(0, 5.7, 2 * V, 8.1), .02, BLANK)
    for v in arches:  # reliefs between
        g = shapely.box(X(v) - 1.05, 6.55, X(v) + 1.05, 7.8)
        W.plate(g.buffer(.14, join_style="mitre").difference(g), .16, 0, TRIM)
        with wearing(M, BLANK=(K.PLASTER, "#b9a89a", 0)):
            W.flat(g, .05, BLANK)
        if fine:
            for i, x in enumerate((-.65, 0, .65)):
                _figure(M, W.P(X(v) + x, 0, .06)[::2], S.y + 6.6, 1.15, W.n, i + int(v), "t", TRIM, .5)
    _cornice(M, S, round_, 8.22, .25, .3)
    _rail(M, S, [(9.9, -V + .1), (U + .1, -V + .1), (U + .1, V - .1), (9.9, V - .1)], 8.24, .95, 0, 2.17, .3)
    with wearing(M, BLANK=red):
        for p, q in (((U, V), (10, V)), ((10, -V), (U, -V))):
            E = Wall(M, S, p, q)
            m = E.L / 2
            g = _arched(m, 1.7, 1.6, 4.6, 7)
            E.plate(shapely.box(0, S.low, E.L, 5.45).difference(g), 0, -.4, BLANK)
            E.flat(g, -.38, GLASS)
            E.plate(g.buffer(.24, quad_segs=2).difference(g), .12, 0, TRIM)
            E.flat(shapely.box(0, 5.4, E.L, 8.1), .02, TRIM)
            for x in (.35, E.L - .35):
                E.box(x - .3, x + .3, F, 5.4, 0, .14, TRIM)
            E.box(0, E.L, S.low, F + .5, 0, .2, TRIM)
            with wearing(M, BLANK=white):
                E.box(m - 1.5, m + 1.5, 6.6, 7.7, 0, .1, BLANK)
        _side(M, S, (10, V), (10, -V), S.low, 8.2, (), hue=ROSE)
    M.level([S.w(*q) for q in ((U - .1, -V), (U - .1, V), (10, V), (10, -V))], S.y + 8.2, LEVEL)


# ------------------------------------------------------------------------------------------------ two columns by the water, and three masts

def _pillar(M, S, lion, fine) -> None:
    n = 28 if fine else 8
    c, Y = S.w(0, 0), S.y
    for r, y in ((2.85, .2), (2.45, .4), (2.05, .6), (1.75, .8)):
        o.slab(M, o.ngon(c, r / math.cos(math.pi / 8), 8, math.pi / 8 + math.atan2(S.e[1], S.e[0])), Y + S.low, Y + y, TRIM)
    r, top = 1.0, 11.9
    o.lathe(M, c, [(1.52, Y + .8), (1.55, Y + 1.0), (1.45, Y + 1.12), (1.2, Y + 1.2), (1.16, Y + 1.34), (1.28, Y + 1.42), (1.28, Y + 1.56), (1.06, Y + 1.62)], n, TRIM, crease=.7)
    with wearing(M, TRIM=(K.PLASTER, "#8f8d8b" if lion else "#b08a7c", 0)):
        o.lathe(M, c, [(1.04, Y + 1.62), (r, Y + 1.8), (.985, Y + 5), (.88, Y + top - .12), (.95, Y + top - .06), (.95, Y + top)], n, TRIM, crease=.6)
    # the head: a round basket that goes over into a square, a slab and a second block on it
    o.lathe(M, c, [(.93, Y + top), (.93, Y + top + .1), (1.0, Y + top + .5), (1.38, Y + top + 1.05), (1.5, Y + top + 1.1)], n, TRIM, crease=.5, **(dict(lobes=8, depth=.12) if fine else {}))
    for h, y0, y1 in ((1.36, 1.05, 1.3), (1.28, 1.3, 1.75), (1.55, 1.75, 1.9), (1.72, 1.9, 2.05)):
        M.box(c, S.e, (h, h), Y + top + y0, Y + top + y1, TRIM, under=True)
    y = Y + top + 2.05
    side = np.array([-S.e[1], S.e[0]])
    if lion:  # it looks to the sea in the east
        M.box(c, side, (1.66, .55), y, y + .12, TRIM)
        M.box(c, side, (1.5, .42), y + .12, y + .3, SHEET)
        _lion(M, np.array(c) - side * .12, y + .3, 2.25, side, SHEET, fine)
        return
    M.box(c, S.e, (.8, .8), y, y + .3, TRIM)
    way = -S.e
    with wearing(M, SHEET=(K.PLASTER, "#cbc4b6", 0)):
        # the dragon he stands on, like a crocodile
        _tubes(M, [([(-1.35, .1, -.05), (-.95, .16, 0), (-.5, .22, .05), (.1, .24, .05), (.6, .2, .05), (.95, .2, .1), (1.3, .15, .16)], [.03, .08, .15, .19, .15, .12, .05]),
                   *(([(x, .2, .05), (x, .1, .05 + e * .26), (x + .08, .02, .05 + e * .3)], [.07, .05, .04]) for x in (-.45, .5) for e in (-1, 1))], c, y + .3, way, 1.15, SHEET, 8 if fine else 4)
    _figure(M, c, y + .62, 2.85, way, 3, "n" if fine else "t")
    q = np.array(c) + side * -.95 + way * .3
    o.lathe(M, q, [(.035, y + .3), (.035, y + 3.6)], 6, IRON)
    o.lathe(M, q, [(.01, y + 3.6), (.1, y + 3.75), (0, y + 4.15)], 4, IRON, crease=2)
    q = np.array(c) + side * .75 + way * .42
    A = Wall(M, S, (0, 0), (0, 1))
    A.a = q
    A.plate(shapely.affinity.scale(shapely.Point(0, y - Y + 1.55).buffer(.5, quad_segs=5 if fine else 2), .8, 1.25), .06, -.06, TRIM)
    k = Wall(M, S, (0, 1), (0, 0))
    k.a = q
    k.flat(shapely.affinity.scale(shapely.Point(0, y - Y + 1.55).buffer(.5, quad_segs=5 if fine else 2), .8, 1.25), .06, TRIM)


def _mast(M, S, fine) -> None:
    c, Y, n = S.w(0, 0), S.y, 20 if fine else 6
    for r, y in ((1.62, .17), (1.3, .34), (1.02, .5)):
        o.slab(M, o.square(c, S.e, r), Y + S.low, Y + y, TRIM)
    with wearing(M, SHEET=(K.PLASTER, "#4a4c3d", 0), GILT=(K.PLASTER, "#66634a", 0)):
        turn = lambda q, k=SHEET, **m: o.lathe(M, c, [(r, Y + y) for r, y in q], n, k, crease=.6, **m)
        turn([(.9, .5), (.9, .62), (.78, .7), (.72, .82), (.76, .9)])
        turn([(.70, .9), (.70, 1.75)])
        turn([(.70, 1.75), (.86, 1.84), (.88, 1.96), (.66, 2.02), (.52, 2.1)])
        turn([(.52, 2.1), (.62, 2.3), (.60, 2.6), (.44, 2.86), (.38, 2.94)], lobes=10 if fine else 0, depth=.12)
        turn([(.38, 2.94), (.5, 3.0), (.5, 3.1), (.32, 3.16), (.30, 3.5), (.36, 3.56), (.36, 3.64), (.24, 3.7)])
        if fine:
            for i in range(6):  # ships and sea gods go round it
                a = i * o.TAU / 6
                w = (math.cos(a), math.sin(a))
                _figure(M, (c[0] + w[0] * .69, c[1] + w[1] * .69), Y + .93, .8, w, i, "t", GILT, .8)
            for i in range(3):
                a = i * o.TAU / 3
                w = np.array([math.cos(a), math.sin(a)])
                _tubes(M, [([(0, .0, 0), (0, .05, .12), (0, .16, .15), (0, .24, .08)], [.07, .07, .06, .05])], np.array(c) + w * .74, Y + 1.98, w, 1.0, SHEET, 6)
    with wearing(M, TRIM=(K.PLASTER, "#74392d", 0)):
        o.lathe(M, c, [(.21, Y + 3.7), (.205, Y + 9), (.17, Y + 18), (.12, Y + 26.5)], 14 if fine else 5, TRIM)
    for y in (3.75, 9.5):
        o.lathe(M, c, [(.21, Y + y), (.25, Y + y + .05), (.25, Y + y + .22), (.2, Y + y + .27)], n, GILT, crease=.5)
    o.lathe(M, c, [(.12, Y + 26.4), (.2, Y + 26.5), (.2, Y + 26.62), (.09, Y + 26.7), (.1, Y + 26.85), (.3, Y + 27.05), (.3, Y + 27.25), (.1, Y + 27.45), (.05, Y + 27.6), (.03, Y + 28.6), (0, Y + 28.7)], 12 if fine else 5, GILT, crease=.7)


def raise_(M, S, fine: bool) -> None:
    n = S.style["name"]
    if n.startswith(MAST):
        _mast(M, S, fine)
    elif n in (LION, SAINT):
        _pillar(M, S, n == LION, fine)
    else:
        {OLD: _old, NEW: _new, WING: _wing, BOOKS: _library, CLOCK: _tower, HALL: _hall}[n](M, S, fine)

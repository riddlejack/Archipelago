"""The highest towers of the skylines people know: the Burj Khalifa, the Petronas Twin Towers, Shanghai's three side by side, Taipei 101 and One World Trade Center.
Every wall of theirs is a skin of glass and metal, so all are laid the same way: rings of plan one over the other with a wall between each two (`_loft`), or petals that
end at heights of their own (`_petals`), on which the page draws panes, floors and mullions (kit.py, Front). Plans stand east and south of the tower's middle, in metres, as on the map."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, WHOLE, quad, wearing
from .newyork import Wall, _edges, _loop, _rod, o_triangles

BURJ, PETRONAS, SHANGHAI, FINANCE, JINMAO, TAIPEI, TRADE = "Burj Khalifa", "Petronas Towers", "Shanghai Tower", "Shanghai World Financial Center", "Jin Mao Tower", "Taipei 101", "One World Trade Center"
ROWS = [dict(name=n, at=at, front=c or at, way=90.0) for n, at, c in (
    (BURJ, (25.197208, 55.274157), None),
    (PETRONAS, (3.157706, 101.711414), (3.157919, 101.711791)),
    (SHANGHAI, (31.235555, 121.501271), None),
    (FINANCE, (31.236577, 121.503041), None),
    (JINMAO, (31.237251, 121.501406), None),
    (TAIPEI, (25.033668, 121.564811), None),
    (TRADE, (40.712999, -74.013189), None))]
TAU = 2 * math.pi
box = shapely.box


def wear(which: str) -> dict:
    metal = {BURJ: "#b4babd", PETRONAS: "#bfc4c7", SHANGHAI: "#b3bbbf", FINANCE: "#a9b2b8", JINMAO: "#a7acad", TAIPEI: "#93a39c", TRADE: "#b5bcc1"}[which]
    stone = {BURJ: "#b9b2a4", PETRONAS: "#b3a596", FINANCE: "#8f8b84", JINMAO: "#8d8882", TAIPEI: "#a39c8f"}.get(which, "#a5a5a2")
    return {BLANK: (K.STONE, stone, .9), TRIM: (K.STONE, stone, WHOLE), SHEET: (K.STEEL, metal, 1.5), GLASS: (K.PANE, "#2c3a42", 1.5), LEVEL: (K.CONCRETE, "#85847f", 0), IRON: (K.METAL, "#33383b", 0),
            TIMBER: (K.METAL, metal, 0), PITCHED: (K.METAL, "#4a4f52", 0), GILT: (K.GOLD, "#b99a5a", 0)}


# ------------------------------------------------------------------------------------------------ skins

def _wall(M, S, a0, b0, b1, a1, y0, y1, u0=0.0, u1=0.0, kind=PITCHED) -> None:
    """One piece of a wall, a to b left to right seen from outside, its foot (0) and its head (1); y0 and y1 may be pairs."""
    ya, yb = y0 if isinstance(y0, tuple) else (y0, y0)
    za, zb = y1 if isinstance(y1, tuple) else (y1, y1)
    P = [np.array([*S.w(*p), y])[[0, 2, 1]] + (0, S.y, 0) for p, y in ((a0, ya), (b0, yb), (b1, zb), (a1, za))]
    n = np.cross(P[2] - P[0], P[3] - P[1])
    l = float(np.linalg.norm(n))
    if l < 1e-4:
        return
    keep = [i for i in range(4) if np.linalg.norm(P[i] - P[i - 1]) > .005]  # (a triangle, where two corners meet)
    if len(keep) > 2:
        uv = [(u0, 0.), (u1, 0.), (u1, 1.), (u0, 1.)]
        M.face([tuple(map(float, P[i])) for i in keep], tuple(map(float, n / l)), kind, [uv[i] for i in keep])


def _ring(g) -> np.ndarray:
    return np.array(_loop(g))


def _way(p) -> np.ndarray:
    """A ring the way `_wall` wants it."""
    p = np.asarray(p, float)
    return p[::-1] if shapely.Polygon(p).exterior.is_ccw else p


def _loft(M, S, r0, r1, y0, y1, front=None, colour="#9b9fa1", kind=SHEET) -> None:
    """The wall between two rings of as many corners each. Each side holds a whole number of the front's windows."""
    lay = (lambda: wearing(M, PITCHED=(front, colour, 0))) if front else (lambda: wearing(M))
    with lay():
        for i in range(len(r0)):
            j = (i + 1) % len(r0)
            L = (math.dist(r0[i], r0[j]) + math.dist(r1[i], r1[j])) / 2
            if L > .02:
                _wall(M, S, r0[i], r0[j], r1[j], r1[i], y0, y1, 0.0, max(1, round(L / front.bay)) * front.bay if front else 0.0, PITCHED if front else kind)


def _lid(M, S, g, y, kind=LEVEL, up=True) -> None:
    for q in shapely.get_parts(g if hasattr(g, "geom_type") else shapely.Polygon(g)):
        for t in o_triangles(q):
            quad(M, [(*S.w(u, v)[:1], S.y + y, S.w(u, v)[1]) for u, v in t], (0, 1 if up else -1, 0), kind)


def _shelf(M, S, ring, y, out, high, under=None, kind=SHEET) -> None:
    """A ledge round a ring: it slopes up and out to its lip and back. Two faces to a side, or three."""
    n = len(ring)
    d = [(ring[(i + 1) % n] - ring[i]) for i in range(n)]
    N = [np.array([-e[1], e[0]]) / max(math.hypot(*e), 1e-6) for e in d]
    lip = np.array([ring[i] + (m := N[i - 1] + N[i]) / max(float(m @ m) / 2, .5) * out for i in range(n)])
    for i in range(n):
        j = (i + 1) % n
        if math.hypot(*d[i]) > .02:
            _wall(M, S, ring[i], ring[j], lip[j], lip[i], y, y + (high if under is None else under), 0, 0, kind)
            _wall(M, S, lip[i], lip[j], ring[j], ring[i], y + (high if under is None else under), y + high + (.02 if under is None else 0), 0, 0, kind)


def _parapet(M, S, a, b, y, high=1.2, thick=.3, kind=SHEET) -> None:
    a, b = np.array(a), np.array(b)
    n = np.array([-(b - a)[1], (b - a)[0]]) / math.dist(a, b) * thick
    _wall(M, S, a, b, b, a, y, y + high, 0, 0, kind)
    _wall(M, S, b - n, a - n, a - n, b - n, y, y + high, 0, 0, kind)
    _wall(M, S, a, b, b - n, a - n, y + high, y + high, 0, 0, kind)


def _petals(M, S, solids, cuts, front, fin=0.0, rail=1.2, y0=0.0) -> None:
    """Bodies that stand in one another, each to its own height: (outline, top). At every height only the rim of what is there is built. `front(y)`: the wall there and its colour; it changes at `cuts`."""
    solids = sorted(solids, key=lambda s: s[1])
    tops = sorted({y0, *(t for _, t in solids), *(c for c in cuts if y0 < c < solids[-1][1])})
    rims = [(g.exterior, g.exterior.length, t) for g, t in solids]
    live = [shapely.union_all([g for g, t in solids if t > y + .01], grid_size=.001) for y in tops[:-1]] + [None]
    for k, (y, z) in enumerate(zip(tops, tops[1:])):
        f, colour = front((y + z) / 2)
        for g in shapely.get_parts(live[k]):
            edges = _edges(g)
            near = [next((r for r in rims[::-1] if r[2] > y + .01 and r[0].distance(shapely.Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) < .02), rims[-1]) for a, b in edges]
            with wearing(M, PITCHED=(f, colour, 0)):
                for (a, b), (rim, full, _) in zip(edges, near):
                    s, t = rim.project(shapely.Point(a)), rim.project(shapely.Point(b))
                    t += full if t - s < -full / 2 else -full if t - s > full / 2 else 0
                    grow = max(1, round(full / f.bay)) * f.bay / full  # (windows a whole number of times round it)
                    _wall(M, S, a, b, b, a, y, z, s * grow, t * grow)
            if fin:
                for i, (a, b) in enumerate(edges):  # a blade at every corner of the many-sided curve, and along what is straight
                    a, b = np.array(a), np.array(b)
                    L = math.dist(a, b)
                    d = (b - a) / L
                    n = np.array([-d[1], d[0]])
                    for q in range(m := max(1, round(L / 2.6))):
                        p = a + d * L * q / m
                        _wall(M, S, p - d * .13, p + n * fin, p + n * fin, p - d * .13, y, z, 0, 0, SHEET)
                        _wall(M, S, p + n * fin, p + d * .13, p + d * .13, p + n * fin, y, z, 0, 0, SHEET)
        open_ = live[k].difference(live[k + 1].buffer(.005)) if live[k + 1] is not None else live[k]
        for g in shapely.get_parts(open_):
            if g.area > .5:
                _lid(M, S, g, z)
                if rail:
                    over = live[k + 1].buffer(.06) if live[k + 1] is not None else None
                    for a, b in _edges(g):
                        if math.dist(a, b) > .3 and (over is None or not over.contains(shapely.Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))):
                            _parapet(M, S, a, b, z, rail)


def _turned(q, t, c=(0.0, 0.0)) -> np.ndarray:
    q = np.asarray(q, float)
    return np.stack([c[0] + q[:, 0] * math.cos(t) - q[:, 1] * math.sin(t), c[1] + q[:, 0] * math.sin(t) + q[:, 1] * math.cos(t)], 1)


def _tube(M, S, c, line, sides, kind=SHEET, crease=.5) -> None:
    o.lathe(M, S.w(*c), [(r, S.y + y) for r, y in line], sides, kind, crease=crease)


def _porch(M, S, p, q, wide=13.0, high=5.2, deep=4.6) -> None:
    """The doors in the middle of a wall from p to q: six leaves of glass in a steel frame, and a roof on four thin posts before them."""
    p, q = np.asarray(p, float), np.asarray(q, float)
    W = Wall(M, S, tuple(p), tuple(q))
    c, h = W.L / 2, wide / 2
    W.box(c - h, c + h, high - .55, high, 0, deep, SHEET)
    W.under(c - h, c + h, high - .56, .02, deep, SHEET)
    W.box(c - h + .4, c + h - .4, .0, high - .5, 0, .35, IRON)
    n = 6
    for i in range(n):
        x = c - h + 1.0 + (wide - 2) * (i + .5) / n
        w = (wide - 2) / n / 2 - .09
        W.sheet(x - w, x + w, .15, 2.75, .40, GLASS)
        W.sheet(x - w, x + w, 2.95, high - .7, .40, GLASS)
    for x in (c - h + .5, c - h / 3, c + h / 3, c + h - .5):
        W.box(x - .11, x + .11, -.4, high - .5, deep - .8, deep - .58, SHEET)


# ------------------------------------------------------------------------------------------------ the Burj Khalifa

WINGS = [math.radians(v) for v in (95.5, -24.5, 215.5)]  # which way its three wings run: from east towards south
TIERS = [  # of each wing from its tip inwards: how far it reaches from the middle, half its breadth, its height
    [(62.5, 9.0, 38), (52.5, 9.8, 130), (43.5, 10.6, 235), (34.5, 11.4, 360), (25.5, 12.2, 520)],
    [(63.5, 9.0, 34), (54.5, 9.8, 105), (45.5, 10.6, 200), (36.5, 11.4, 315), (27.5, 12.2, 460)],
    [(63.0, 9.0, 42), (54.0, 9.8, 70), (45.0, 10.6, 160), (36.0, 11.4, 270), (26.5, 12.2, 405)]]
CORE = [(275.5, 19.5, 8.5, 545), (35.5, 18.0, 8.5, 560), (155.5, 17.5, 8.5, 580), (-24.5, 15.6, 7.0, 605), (95.5, 15.0, 7.0, 625), (215.5, 14.6, 7.0, 645), (275.5, 12.6, 5.6, 662), (35.5, 11.2, 5.4, 682), (155.5, 10.6, 5.2, 702)]
PLANT = [(38, 43), (112, 119), (225, 233), (330, 338), (436, 444), (538, 545), (598, 605)]  # floors of machines: dark louvres right round the tower
SKIN = K.Front(bay=1.3, pier=.16, storey=3.45, band=.85, deep=.10, sunk=.4, bars=1, glass="#93a3ad", bands="#a3acb1")
LOUVRE = K.Front(bay=1.3, pier=.16, storey=1.2, band=.55, deep=.30, sunk=.2, bars=1, glass="#343c41", bands="#757e83")
WINGFOOT = [[(-18, 17), (-20, 69), (-9, 93), (6, 71), (13, 19)], [(24, 5), (68, -15), (85, -36), (59, -39), (11, -24)], [(-7, -25), (-47, -51), (-74, -55), (-62, -31), (-25, 0)]]


def _bullet(t, r, half, fine, c=(0.0, -1.0), blunt=1.0, step=2.6):
    """A petal from the middle out to r along t: straight sides and a round nose."""
    n = max(4, round(math.pi * half / step)) if fine else 4
    q = np.linspace(-math.pi / 2, math.pi / 2, n + 1)
    p = [(0, -half), *((r - half * blunt + half * blunt * math.cos(a), half * math.sin(a)) for a in q), (0, half)]
    return shapely.Polygon(_turned(p, t, c))


def _burj(M, S, fine) -> None:
    solids = []
    for t, tiers in zip(WINGS, TIERS):
        for i, (r, half, top) in enumerate(tiers):  # each step of a wing: a round nose between two shoulders that stand back
            solids += [(_bullet(t, r, half * .58, fine), top), (_bullet(t, r - 6.4, half, fine, blunt=.5), top)] if fine else [(_bullet(t, r - 1.0, half, fine), top)]
    solids += [(_bullet(math.radians(t), r, half, fine), top) for t, r, half, top in CORE]
    solids.append((shapely.Point(0, -1.0).buffer(8.2, quad_segs=4 if fine else 2), 712))
    dark = lambda y: any(a < y < b for a, b in PLANT)
    _petals(M, S, solids, [v for p in PLANT for v in p], lambda y: (LOUVRE, "#a5adb1") if dark(y) else (SKIN, "#c3c9cc"), .34 if fine else 0, rail=1.3 if fine else 0)
    # three stubs that carry the spire on, and the spire, tube in tube
    n = 16 if fine else 6
    for t, r, top in ((275.5, 3.6, 724), (35.5, 3.5, 742), (155.5, 3.4, 762)):
        a = math.radians(t)
        _tube(M, S, (2.7 * math.cos(a), -1 + 2.7 * math.sin(a)), [(r, 700), (r, top), (r * .7, top + 2.5), (0, top + 2.6)], n)
    _tube(M, S, (0, -1), [(3.1, 710), (3.0, 770), (2.4, 773), (2.3, 789), (1.6, 792), (1.5, 806), (.9, 808.5), (.75, 820), (.3, 821), (.12, 828)], n)
    if fine:
        for y in (*range(716, 770, 9), 778, 784, 797, 802):
            _tube(M, S, (0, -1), [(3.0, y), (3.35 if y < 772 else 2.7 if y < 790 else 1.85, y + .2), (3.35 if y < 772 else 2.7 if y < 790 else 1.85, y + .6), (1.4, y + .8)], n)
    # what lies at its foot: a low wing of glass under each of the three, and between them the round pavilions of the doors
    for q, t in zip(WINGFOOT, WINGS):
        g = shapely.Polygon(q)
        r = _ring(g)
        _loft(M, S, r, r, 0, 7.6, HALL, "#c3c9cc")
        _roof(M, S, g, 7.6, fine)
    for t in (275.5, 35.5, 155.5):
        a = math.radians(t)
        for k, (r0, half, y0, y1) in enumerate(((36.5, .50, 0, 5.2), (36.5, .50, 5.2, 10.0), (36.5, .50, 10.0, 14.6))):
            q = np.linspace(a - half, a + half, 15 if fine else 6)
            f = lambda r: _way([(0, -1), *((r * math.cos(v), -1 + r * math.sin(v)) for v in q)])
            _loft(M, S, f(r0 - k * .5), f(r0 - k * .5), y0, y1, HALL, "#c3c9cc")
            if k == 2:
                _roof(M, S, shapely.Polygon(f(r0 - k * .5)), y1, fine, 1.6)
            elif fine:
                _roof(M, S, shapely.Polygon(f(r0 - k * .5)), y1, fine, .9, .5)


HALL = K.Front(bay=2.1, pier=.14, storey=5.0, band=.45, deep=.16, sunk=.4, bars=1, glass="#7d8f99", bands="#a3acb1")


def _roof(M, S, g, y, fine, out=.8, thick=.7, kind=SHEET) -> None:
    """A slab that stands out over a wall on all sides."""
    h = g.buffer(out, join_style="mitre")
    r = _ring(h)
    _loft(M, S, r, r, y - .02, y + thick, kind=kind)
    _lid(M, S, h, y + thick, kind if thick < .6 else LEVEL)
    if fine:
        _lid(M, S, h, y - .02, kind, up=False)


# ------------------------------------------------------------------------------------------------ the Petronas Towers

TWINS = [((-40.7, 34.7), 10.9), ((40.65, -34.7), -2.9)]  # the middle of each, and which way one of its eight points looks
BUSTLE = [((-65.25, -.6), (-58.0, 6.0)), ((8.3, -63.1), (18.2, -54.2))]  # the round tower beside each, up to the 44th floor, and what joins them
SHAFT = [(0, 240, 29.3, 29.3), (240, 295, 27.1, 27.1), (295, 325.5, 24.3, 23.7), (325.5, 355, 19.9, 18.6), (355, 371, 13.6, 11.2)]  # its steps: from, to, how far its points reach below and above
RIBBON = K.Front(bay=1.45, pier=.10, storey=4.0, band=2.05, foot=0.0, deep=.22, sunk=0, bars=1, glass="#5e7682", bands="#b9bfc3")
TALLHALL = K.Front(bay=2.9, pier=.5, storey=10.0, band=1.6, deep=.6, sunk=.1, bars=2, glass="#4d626c", bands="#b9bfc3")


def _star(R, fine) -> np.ndarray:
    """Two squares turned against each other, and in each of the eight inner corners a round bay."""
    tip = [(R * math.cos(k * TAU / 8), R * math.sin(k * TAU / 8)) for k in range(8)]
    a, b = shapely.Polygon(tip[::2]), shapely.Polygon(tip[1::2])
    r = R * math.cos(math.pi / 4) / math.cos(math.pi / 8)
    g = shapely.union_all([a, b, *(shapely.Point(r * math.cos((k + .5) * TAU / 8), r * math.sin((k + .5) * TAU / 8)).buffer(R * .158, quad_segs=4 if fine else 2) for k in range(8))])
    return _ring(g)


def _petronas(M, S, fine) -> None:
    unit = _star(1.0, fine)
    for (c, t), (b, joint) in zip(TWINS, BUSTLE):
        t = math.radians(t)
        ring = lambda R: _turned(unit * R, t, c)
        for i, (y0, y1, R0, R1) in enumerate(SHAFT):
            if not i:
                _loft(M, S, ring(R0), ring(R0), 0, 20, TALLHALL, "#c2c7ca")
                _loft(M, S, ring(R0), ring(R0), 20, y1, RIBBON, "#c2c7ca")
            else:
                _loft(M, S, ring(R0), ring(R1), y0, y1, RIBBON, "#c2c7ca")
            _lid(M, S, ring(R1), y1 + .02)
            if fine:
                for y in np.arange(max(y0, 16) + 1.55, y1 - .5, 4.0):  # at every floor a blade of steel keeps the sun off the glass below it
                    f = (y - y0) / (y1 - y0)
                    _shelf(M, S, ring(R0 + (R1 - R0) * f), float(y), .50, .34, .14)
                _shelf(M, S, ring(R1), y1 - 1.2, .55, 1.9, 1.0)
                r = ring(R1)
                for p, q in zip(r, np.roll(r, -1, 0)):
                    if math.dist(p, q) > .3:
                        _parapet(M, S, p, q, y1 + .6, .9, .35)
        # the crown: a dome in rings, a stem, a ball of rings, a needle
        n = 32 if fine else 10
        dome = [(9.4, 371), (9.2, 374), (8.4, 377), (7.2, 379.8), (5.9, 382), (5.7, 385.5), (4.6, 388), (3.7, 390), (3.5, 395), (2.7, 397), (2.3, 405), (1.7, 420), (1.3, 432)]
        with wearing(M, PITCHED=(RIBBON, "#c2c7ca", 0)):
            _tube(M, S, c, dome, n)
        if fine:
            for y, r in ((371.3, 9.4), (373.2, 9.2), (375.1, 8.9), (377, 8.4), (378.9, 7.6), (380.8, 6.6), (382.6, 5.9), (385, 5.7), (387, 5.1), (389.5, 3.9), (392.5, 3.6), (395.4, 3.4), (399, 2.65), (403, 2.4), (409, 2.15), (415, 1.9)):
                _tube(M, S, c, [(r - .3, y - .25), (r + .38, y), (r + .38, y + .22), (r - .3, y + .45)], n)
            for i in range(-6, 7):  # the ball: fourteen rings, one more broad than the next
                h = i * .42
                r = math.sqrt(max(2.95 ** 2 - h * h, .2))
                _tube(M, S, c, [(r - .30, 435 + h - .13), (r, 435 + h - .06), (r, 435 + h + .10), (r - .30, 435 + h + .16)], 20)
            _tube(M, S, c, [(0, 432.2), (1.6, 432.8), (2.4, 434), (2.5, 435), (2.4, 436), (1.6, 437.2), (0, 437.8)], 14, IRON)
        else:
            _tube(M, S, c, [(1.3, 432), (2.7, 433.6), (2.9, 435), (2.7, 436.4), (1.0, 438)], 8)
        _tube(M, S, c, [(1.0, 437.4), (.85, 440), (.5, 442), (.40, 447), (.05, 452)], 10 if fine else 5)
        # the round tower beside it
        q = np.arange(n) * TAU / n
        round_ = lambda r: _way(np.stack([b[0] + r * np.cos(q), b[1] + r * np.sin(q)], 1))
        d = np.array(c) - b
        d = d / math.hypot(*d)
        s = np.array([-d[1], d[0]])
        neck = _way([np.array(b) + s * 6.4, np.array(b) - s * 6.4, np.array(c) - s * 6.4, np.array(c) + s * 6.4])
        for g, top in ((round_(11.3), 178.0), (neck, 171.0)):
            _loft(M, S, g, g, 0, 20, TALLHALL, "#c2c7ca")
            _loft(M, S, g, g, 20, top, RIBBON, "#c2c7ca")
            _lid(M, S, g, top + .02)
            if fine:
                for y in np.arange(17.55, top - .5, 4.0):
                    _shelf(M, S, g, float(y), .50, .34, .14)
        _tube(M, S, b, [(11.4, 177.0), (11.8, 177.6), (11.8, 178.6), (9.2, 179.2), (9.0, 183), (6, 184.6), (0, 185.2)], n)
    _skybridge(M, S, fine)


def _skybridge(M, S, fine) -> None:
    """Two storeys of bridge between the 41st and 42nd floors, and the two legs that come up to its middle from the 29th."""
    a, b = np.array(TWINS[0][0]), np.array(TWINS[1][0])
    d = (b - a) / math.dist(a, b)
    s = np.array([-d[1], d[0]])
    m, half = (a + b) / 2, math.dist(a, b) / 2 - 25.0
    at = lambda x, z, y=0.0: (float((m + d * x + s * z)[0]), float((m + d * x + s * z)[1]))
    P = lambda x, y, z: (S.w(*at(x, z))[0], S.y + y, S.w(*at(x, z))[1])
    g = _way([at(-half, -2.6), at(half, -2.6), at(half, 2.6), at(-half, 2.6)])
    y0, y1 = 170.0, 179.4
    _loft(M, S, g, g, y0 + 1.0, y1 - .7, BRIDGE, "#c2c7ca")
    for lo, hi, out in ((y0, y0 + 1.0, .5), (y0 + 4.4, y0 + 5.2, .4), (y1 - .7, y1, .5)):
        h = _way([at(-half, -2.6 - out), at(half, -2.6 - out), at(half, 2.6 + out), at(-half, 2.6 + out)])
        _loft(M, S, h, h, lo, hi)
        _lid(M, S, h, hi, SHEET)
        _lid(M, S, h, lo, SHEET, up=False)
    n = 14 if fine else 5
    foot, top = (half + 1.2, 117.0), (1.6, 169.2)
    for k in (-1, 1):
        for z in (-1.75, 1.75):
            p, q = np.array(P(k * foot[0], foot[1], z)), np.array(P(k * top[0], top[1], z))
            _pipe(M, p, q, .55, n)
        if fine:
            for f in (.06, .5, .94):
                x, y = k * (foot[0] + (top[0] - foot[0]) * f), foot[1] + (top[1] - foot[1]) * f
                _pipe(M, np.array(P(x, y, -1.75)), np.array(P(x, y, 1.75)), .25, 8)
    M.box(S.w(*at(0, 0)), tuple(np.array(S.w(*at(1, 0))) - S.w(*at(0, 0))), (2.6, 2.4), S.y + 168.4, S.y + 170.0, SHEET, under=True)


BRIDGE = K.Front(bay=2.0, pier=.16, storey=4.2, band=.6, foot=171.0, deep=.15, sunk=.2, bars=1, glass="#5e7682", bands="#b9bfc3")


def _pipe(M, p, q, r, n, kind=SHEET) -> None:
    d = (q - p) / np.linalg.norm(q - p)
    a = np.cross(d, (0, 1, 0))
    a /= np.linalg.norm(a)
    b = np.cross(d, a)
    k = [a * math.cos(t) + b * math.sin(t) for t in np.arange(n) * TAU / n]
    for u, v in zip(k, k[1:] + k[:1]):
        quad(M, [p + u * r, q + u * r, q + v * r, p + v * r], u + v, kind)


# ------------------------------------------------------------------------------------------------ the Shanghai Tower

PLATES = [(0, 1.02), (45, 1.0), (135, .914), (225, .822), (315, .735), (382, .690), (427, .655), (472, .625), (517, .595), (552, .565), (590, .537), (632, .505)]  # how much of its plan is left, by height
TWIST = math.radians(118.0) / 632
ZONES = [37, 103, 170, 238, 310, 383, 459, 536]  # where the floors of machines part its nine neighbourhoods
CURTAIN = K.Front(bay=2.15, pier=.07, storey=4.5, band=.34, deep=.10, sunk=.3, bars=1, glass="#9db0ba", bands="#aab5ba")
VENTS = K.Front(bay=2.15, pier=.07, storey=1.5, band=.6, deep=.25, sunk=.2, bars=1, glass="#4a575e", bands="#8d999e")


def _drop(y, n) -> np.ndarray:
    """Its plan at a height: a triangle so rounded that it is nearly a circle, turned as it rises, with a groove cut in at one of its corners."""
    k = float(np.interp(y, *zip(*PLATES)))
    f = np.unique(np.r_[np.linspace(0, TAU, n, endpoint=False), GROOVE])
    r = 46.6 + 7.2 * np.cos(3 * f) + 1.0 * np.cos(6 * f)
    r = np.where((f > GROOVE[1] - 1e-9) & (f < GROOVE[2] + 1e-9), r - 8.0, r)
    t = f + math.radians(-85) + TWIST * y
    return np.stack([np.cos(t) * r, np.sin(t) * r], 1) * k, f


GROOVE = np.array([.110, .116, .245, .330])


def _shanghai(M, S, fine) -> None:
    n = 84 if fine else 27
    dark = lambda y: any(a < y < a + 6 for a in ZONES)
    ys = sorted({0.0, 565.0, *(float(v) for a in ZONES for v in (a, a + 6)), *np.arange(12, 565, 13.5 if fine else 45).tolist()})
    ys = [y for i, y in enumerate(ys) if not i or y - ys[i - 1] > 2 or y in (565.0,) or any(y in (a, a + 6) for a in ZONES)]
    flip = lambda p: p[::-1]
    f = flip(_drop(0, n)[1])
    r = flip(_drop(200, n)[0])
    bays = [max(1, round(math.dist(a, b) / 2.15)) for a, b in zip(r, np.roll(r, -1, 0))]
    run = np.r_[0, np.cumsum(bays)] * 2.15
    for y0, y1 in zip(ys, ys[1:]):
        r0, r1 = flip(_drop(y0, n)[0]), flip(_drop(y1, n)[0])
        front, hue = (VENTS, "#a3aeb3") if dark((y0 + y1) / 2) else (CURTAIN, "#b9c3c8")
        with wearing(M, PITCHED=(front, hue, 0)):
            for i in range(len(r0)):
                j = (i + 1) % len(r0)
                _wall(M, S, r0[i], r0[j], r1[j], r1[i], y0, y1, float(run[i]), float(run[i + 1]))
        if fine and dark((y0 + y1) / 2):
            _shelf(M, S, r0, y0 - .3, .45, .7, .35); _shelf(M, S, r1, y1 - .3, .45, .7, .35)
    # the crown: the skin goes on alone, higher and higher round the tower, and stops at the groove
    r = [flip(_drop(y, n)[0]) for y in (565.0, 580.0, 600.0, 616.0, 632.0)]
    k = ((GROOVE[1] - f) % TAU) / TAU  # 0 right before the groove, and once round to behind it
    top = 632 - 44 * np.clip(k, 0, 1) ** .85
    lay = [565.0, 580.0, 600.0, 616.0, 632.0]
    skin = lambda i, y: np.array([np.interp(y, lay, [q[i][a] for q in r]) for a in (0, 1)])
    for i in range(len(f)):
        j = (i + 1) % len(f)
        ta, tb = float(top[i]), float(top[j])
        if abs(ta - tb) > 20:
            ta = tb = min(ta, tb)
        steps = 3 if fine else 1
        for q in range(steps):
            a0, a1, b0, b1 = (565 + (t - 565) * v / steps for t in (ta, tb) for v in (q, q + 1))
            with wearing(M, PITCHED=(CURTAIN, "#b9c3c8", 0)):
                _wall(M, S, skin(i, a0), skin(j, b0), skin(j, b1), skin(i, a1), (a0, b0), (a1, b1), float(run[i]), float(run[i + 1]))
            _wall(M, S, skin(j, b0) * .975, skin(i, a0) * .975, skin(i, a1) * .975, skin(j, b1) * .975, (b0, a0), (b1, a1), 0, 0, TIMBER)
        _wall(M, S, skin(i, ta), skin(j, tb), skin(j, tb) * .975, skin(i, ta) * .975, (ta, tb), (ta + .01, tb + .01), 0, 0, SHEET)
        if fine and i % 2 == 0:  # ribs of steel behind it
            _wall(M, S, skin(i, 572) * .975, skin(i, 572) * .93, skin(i, ta) * .955, skin(i, ta) * .975, 572, ta - .5, 0, 0, SHEET)
            _wall(M, S, skin(i, 572) * .93, skin(i, 572) * .975, skin(i, ta) * .975, skin(i, ta) * .955, 572, ta - .5, 0, 0, SHEET)
    ring = np.array([skin(i, 576) * .98 for i in range(len(f))])
    _lid(M, S, ring, 576)
    g = ring * .55
    _loft(M, S, g, g, 576, 588, VENTS, "#8d989d")
    _lid(M, S, g, 588)
    # its foot: a hall of tall panes, and a stone kerb
    if fine:
        r0 = flip(_drop(0, n)[0])
        _shelf(M, S, flip(_drop(20.5, n)[0]) * .998, 20.5, 1.4, .8, .4)
        _shelf(M, S, r0, -.5, .5, 1.0, .9, BLANK)
        for i in (n // 6, n // 2, 5 * n // 6):
            a, b = r0[i], r0[(i + 3) % len(r0)]
            d = np.array([-(b - a)[1], (b - a)[0]]) / math.dist(a, b)
            _porch(M, S, a + d * .5, b + d * .5, 11.0, 5.6, 5.0)


# ------------------------------------------------------------------------------------------------ the Shanghai World Financial Center

EDGE = [(27.3, -32.4), (32.6, 27.1), (-27.3, 32.4), (-32.6, -27.1)]  # the corners of its square, round from the one in the north-east
PANES = K.Front(bay=1.5, pier=.08, storey=4.2, band=.95, deep=.10, sunk=.2, bars=1, glass="#8299a8", bands="#93a2ab")
SHADE = K.Front(bay=1.5, pier=.08, storey=1.4, band=.6, deep=.20, sunk=.2, bars=1, glass="#47555f", bands="#7f8c94")
STOPS = 72, 127, 181, 236, 291, 345, 399  # floors to flee to
GATE = 424.0, 474.0, 18.5, 27.0  # the opening: its sill and head, and half its breadth at each


def _finance(M, S, fine) -> None:
    """A square shaft whose north-west and south-east corners two great arcs cut away, more and more, until a blade is left from corner to corner; near the top a gate through it."""
    a, c = np.array(EDGE[0]), np.array(EDGE[2])
    D = math.dist(a, c) / 2
    e = (c - a) / (2 * D)
    n = np.array([-e[1], e[0]])
    mid = (a + c) / 2
    thick = lambda y: D - (D - 5.2) * max(0.0, (y - 18) / 474) ** 1.75
    P = lambda x, z: mid + e * x + n * z
    dark = lambda y: any(p < y < p + 4.2 for p in STOPS)
    ys = sorted({0.0, 18.0, GATE[0], GATE[1], 480.0, 492.0, *(v for p in STOPS for v in (p, p + 4.2)), *np.arange(30, 420, 14 if fine else 60).tolist(), *(440.0, 456.0)})
    ys = [y for i, y in enumerate(ys) if not i or y - ys[i - 1] > 1.5]
    for y0, y1 in zip(ys, ys[1:]):
        t0, t1 = thick(y0), thick(y1)
        x0, x1 = D - t0, D - t1  # where along the blade the cut meets the square's sides
        front, hue = (HALL, "#8f8b84") if y1 < 19 else (SHADE, "#94a1a9") if dark((y0 + y1) / 2) else (PANES, "#aab6bd")
        hole = GATE[0] - .01 < (y0 + y1) / 2 < GATE[1]
        w0, w1 = (float(np.interp(y, GATE[:2], GATE[2:])) for y in (y0, y1)) if hole else (0, 0)
        with wearing(M, PITCHED=(front, hue, 0)):
            for s in (-1, 1):  # the two sides of the blade
                for k in (-1, 1):  # what is left of the square's walls: from its sharp corner to the cut
                    A, B0, B1 = P(k * D, 0), P(k * x0, s * t0), P(k * x1, s * t1)
                    _skew(M, S, (A, B0, B1, A), y0, y1, (0, math.dist(A, B0), math.dist(A, B1), 0), n * s + e * k)
                    if hole:
                        _skew(M, S, [P(k * x0, s * t0), P(k * w0, s * t0), P(k * w1, s * t1), P(k * x1, s * t1)], y0, y1, (k * x0, k * w0, k * w1, k * x1), n * s)
                if not hole and x1 > .05:
                    _skew(M, S, [P(-x0, s * t0), P(x0, s * t0), P(x1, s * t1), P(-x1, s * t1)], y0, y1, (-x0, x0, x1, -x1), n * s)
        if hole:  # the cheeks of the gate
            for k in (-1, 1):
                with wearing(M, PITCHED=(K.STEEL, "#a9b2b8", 1.5)):
                    _skew(M, S, [P(k * w0, t0), P(k * w0, -t0), P(k * w1, -t1), P(k * w1, t1)], y0, y1, (0, 0, 0, 0), -e * k)
    t = [thick(y) for y in GATE[:2]]
    _lid(M, S, _way([P(-GATE[2], -t[0]), P(GATE[2], -t[0]), P(GATE[2], t[0]), P(-GATE[2], t[0])]), GATE[0], SHEET)
    _lid(M, S, _way([P(-GATE[3], -t[1]), P(GATE[3], -t[1]), P(GATE[3], t[1]), P(-GATE[3], t[1])]), GATE[1], SHEET, up=False)
    t = thick(492)
    _lid(M, S, _way([P(-D, 0), P(t - D, -t), P(D - t, -t), P(D, 0), P(D - t, t), P(t - D, t)]), 492, SHEET)
    if fine:  # a base of stone, and doors under a roof on each side
        r = _way(EDGE)
        for y, z, out in ((-1, 1.1, .5), (5.6, 6.4, .7), (17.4, 18.6, .5)):
            h = _ring(shapely.Polygon(r).buffer(out, join_style="mitre"))
            _loft(M, S, h, h, y, z, kind=BLANK); _lid(M, S, h, z, BLANK); _lid(M, S, h, y, BLANK, up=False)
        for p, q in zip(r, np.roll(r, -1, 0)):
            W = Wall(M, S, tuple(p), tuple(q))
            for x in np.linspace(.9, W.L - .9, 11):
                W.box(x - .8, x + .8, 1.1, 5.6, 0, .45, BLANK); W.box(x - .8, x + .8, 6.4, 17.4, 0, .45, BLANK)
            _porch(M, S, p, q, 10.4, 5.4, 5.0)


def _skew(M, S, q, y0, y1, u, out) -> None:
    """A wall whose ends lean and that looks towards `out`: each corner says for itself where along the wall it lies."""
    P = [(S.w(*p)[0], S.y + y, S.w(*p)[1]) for p, y in zip(q, (y0, y0, y1, y1))]
    A = np.array(P)
    n = np.cross(A[2] - A[0], A[3] - A[1])
    l, way = float(np.linalg.norm(n)), np.array(S.w(*out)) - S.w(0, 0)
    keep = [i for i in range(4) if np.linalg.norm(A[i] - A[i - 1]) > .02]
    if float(n[[0, 2]] @ way) < 0:
        n, keep = -n, keep[::-1]
    if l > 1e-4 and len(keep) > 2:
        M.face([tuple(map(float, P[i])) for i in keep], tuple(map(float, n / l)), PITCHED, [(float(u[i]) + 90.0, 0.) for i in keep])


# ------------------------------------------------------------------------------------------------ the Jin Mao Tower

FLOORS = np.cumsum([0, 16, 14, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1])  # each part of it is a little lower than the one below
HALF = [26.8, 26.0, 25.1, 24.1, 23.0, 21.8, 20.4, 18.8, 17.0, 15.0, 13.0, 11.2]
LATTICE = K.Front(bay=1.5, pier=.40, storey=2.0, band=.44, deep=.30, sunk=.35, bars=1, glass="#74838b", bands="#a7adaf")


def _jin(f) -> float:
    return 0.0 if not f else 10 + (f - 1) * 4.0 if f <= 52 else 214 + (f - 52) * 3.5


def _notched(a, steps, out=0.0) -> np.ndarray:
    """A square of half a side `a` whose corners step back: `steps` (from the side, from the corner) in the one eighth of the plan; the last lies on the diagonal."""
    q = [(a + out, 0.0)]
    for back, wide in steps:
        q += [(q[-1][0], a - wide), (a - back + out, a - wide)]
    q = q[1:]
    q += [(v, u) for u, v in q[::-1]]
    p = [(x * c - y * s, x * s + y * c) for c, s in ((1, 0), (0, 1), (-1, 0), (0, -1)) for x, y in q]
    return _way([v for i, v in enumerate(p) if math.dist(v, p[i - 1]) > .02])


def _jinmao(M, S, fine) -> None:
    plan = lambda a, out=0.0: _notched(a, [(a * .055, a * .42), (a * .11, a * .26), (a * .175, a * .175)] if fine else [(a * .08, a * .34), (a * .175, a * .175)], out)
    for i, a in enumerate(HALF):
        y0, y1 = _jin(FLOORS[i]), _jin(FLOORS[i + 1])
        flare = 1.05 if i < 9 else .8
        h = min(6.0, (y1 - y0) * .5)
        _loft(M, S, plan(a), plan(a), y0, y1 - h, LATTICE, "#bfc3c3")
        _loft(M, S, plan(a), plan(a, flare), y1 - h, y1, LATTICE, "#c9cccc")  # like the eaves of a pagoda: each part leans out at its head
        _lid(M, S, plan(a, flare), y1, SHEET)
        if fine:
            for y, out in ((y1 - h, 0.0), (y1 - h / 2, flare / 2)):
                _shelf(M, S, plan(a, out), y - .2, .55, .5, .2)
            _shelf(M, S, plan(a, flare), y1 - .5, .75, 1.1, .7)
            r = plan(a, flare + .1)
            for p in r:  # and a finial at each of its corners
                M.box(S.w(*p), (1.0, 0.0), (.16, .16), S.y + y1 - 3, S.y + y1 + 2.6, SHEET)
            for p in plan(a):  # a tube of steel up every corner
                M.box(S.w(*p), (1.0, 0.0), (.22, .22), S.y + y0, S.y + y1 - h, SHEET)
    y = _jin(88)
    for k, (a, h) in enumerate(((9.7, 8), (8.0, 7), (6.4, 6.5), (5.0, 6), (3.7, 6), (2.6, 6.5))):  # the crown: smaller and smaller, each turned an eighth against the last
        p = plan(a) if k % 2 == 0 else _turned(plan(a), math.pi / 4)
        q = plan(a, .8) if k % 2 == 0 else _turned(plan(a, .8), math.pi / 4)
        _loft(M, S, p, p, y, y + h * .6, LATTICE, "#c9cccc")
        _loft(M, S, p, q, y + h * .6, y + h)
        _lid(M, S, q, y + h, SHEET)
        if fine:
            for v in q:
                M.box(S.w(*v), (1.0, 0.0), (.10, .10), S.y + y + h - 1.5, S.y + y + h + 1.6, SHEET)
        y += h
    _tube(M, S, (0, 0), [(1.7, y), (1.3, y + 6), (2.0, y + 7), (.9, y + 9), (.6, y + 22), (1.0, y + 23), (.4, y + 24.5), (.05, 420.5)], 12 if fine else 5)
    # low halls that reach out to the four sides, with vaulted roofs of glass
    for t in range(4):
        L = 46.0
        r = _way(_turned([(20, -9.1), (L, -9.1), (L, 9.1), (20, 9.1)], t * math.pi / 2))
        _loft(M, S, r, r, 0, 13.5, HALL, "#a9aeaf")
        _roof(M, S, shapely.Polygon(r), 13.5, fine, .9, .9)
        if fine:
            for x in (-9.1, -4.6, 0, 4.6, 9.1):
                p = _turned([(L + .5, x)], t * math.pi / 2)[0]
                M.box(S.w(*p), (1.0, 0.0), (.55, .55), S.y - .5, S.y + 13.5, BLANK)
    g = _way([(-27.6, -27.6), (27.6, -27.6), (27.6, 27.6), (-27.6, 27.6)])
    _loft(M, S, g, g, -1, 6.2, HALL, "#8d8882"); _loft(M, S, g, g, 6.2, 7.4, kind=BLANK); _lid(M, S, g, 7.4, BLANK)


# ------------------------------------------------------------------------------------------------ Taipei 101

JADE = K.Front(bay=1.55, pier=.16, storey=4.2, band=1.05, foot=0.0, deep=.14, sunk=.3, bars=1, glass="#5f8a83", bands="#7d9a90")
GRILLE = K.Front(bay=1.55, pier=.16, storey=1.4, band=.6, foot=0.0, deep=.25, sunk=.2, bars=1, glass="#26332f", bands="#64766e")
SLANT = math.radians(1.2)
MALL = [(-14.5, -62.7), (-61.9, -63.7), (-64.4, 56.0), (-25.5, 56.8), (-25.3, 47.4), (-1.0, 48.0), (-1.3, 65.1), (21.6, 65.6), (63.1, 66.5), (63.6, 40.5),
        (64.4, 2.2), (47.2, 1.9), (47.7, -22.6), (57.0, -22.4), (57.9, -61.2), (9.8, -62.2)]  # the shops beside it, from the middle of the whole block


def _square(a, fine, k=1.0) -> np.ndarray:
    """Its plan: a square with corners like a saw's teeth, two to each."""
    return _turned(_notched(a, [(1.7 * k, 5.4 * k), (3.6 * k, 3.6 * k)] if fine else [(3.0 * k, 3.0 * k)]), SLANT)


def _taipei(M, S, fine) -> None:
    ring = lambda a, k=1.0: _square(a, fine, k)
    foot = 115.0
    slope = lambda y: 31.6 - 8.8 * y / foot
    ys = [0, 8.4, 50.4, 58.8, 100.8, foot] if fine else [0, foot]
    for y0, y1 in zip(ys, ys[1:]):
        _loft(M, S, ring(slope(y0)), ring(slope(y1)), y0, y1, GRILLE if y1 - y0 < 9 and y0 > 9 else JADE, "#8fa49c")
    _lid(M, S, ring(slope(foot)), foot)
    if fine:
        for y in np.arange(16.8, foot - 4, 8.4):
            _shelf(M, S, ring(slope(y)), float(y), .35, .5, .15)
        _shelf(M, S, ring(slope(foot)), foot - 1.2, .9, 2.0, 1.2)
        for t in range(4):  # the great coins over the 24th floor
            _coin(M, S, t * math.pi / 2 + SLANT, slope(101) + .35, 101.0, 6.2)
    y, h = foot, 33.95
    for i in range(8):
        a0, a1 = 22.5, 26.6
        at = lambda f: ring(a0 + (a1 - a0) * f)
        _loft(M, S, at(0), at(.125), y, y + h / 8, GRILLE, "#8fa49c")
        _loft(M, S, at(.125), at(1), y + h / 8, y + h, JADE, "#8fa49c")
        _shelf(M, S, at(1), y + h - .9, 1.3 if fine else .9, 1.5, .8)
        _lid(M, S, at(1), y + h + .58)
        if fine:
            for f in np.arange(2, 8) / 8:
                _shelf(M, S, at(f), y + h * f - .15, .32, .45, .12)
            for t in range(4):
                _ruyi(M, S, t * math.pi / 2 + SLANT, a1, y + h, 5.2)
                c = _turned([(a1 - 2.2, a1 - 2.2)], t * math.pi / 2 + SLANT)[0]  # the curled heads at the corners
                e = _turned([(1, 1)], t * math.pi / 2 + SLANT)[0] / math.sqrt(2)
                _curl(M, S, c, e, y + h + .6)
        y += h
    y += .58
    for a0, a1, h in ((17.0, 17.6, 6.0), (13.6, 14.2, 7.0), (10.4, 12.2, 30.0), (8.6, 8.8, 5.0)):
        _loft(M, S, ring(a0, a0 / 27), ring(a1, a0 / 27), y, y + h, JADE if h > 6.5 else GRILLE, "#8fa49c")
        _shelf(M, S, ring(a1, a0 / 27), y + h - .6, .8, 1.2, .6)
        _lid(M, S, ring(a1, a0 / 27), y + h + .58)
        y += h + .58
    n = 20 if fine else 7
    _tube(M, S, (0, 0), [(6.8, y), (6.8, y + 3), (5.6, y + 3.6), (5.4, y + 7), (3.9, y + 8), (3.6, y + 12), (2.6, y + 13)], n)
    _tube(M, S, (0, 0), [(2.6, y + 13), (2.2, 470), (2.9, 471), (2.9, 472.2), (1.7, 473), (1.5, 486), (2.0, 487), (2.0, 488), (1.0, 489), (.8, 499), (.35, 500.5), (.05, 508)], n)
    if fine:
        for v in np.arange(y + 15, 498, 2.6):
            r = float(np.interp(v, [450, 470, 473, 486, 489, 499], [2.6, 2.2, 1.7, 1.5, 1.0, .8]))
            _tube(M, S, (0, 0), [(r - .1, v), (r + .3, v + .15), (r + .3, v + .45), (r - .1, v + .6)], 14)
    # the mall beside it
    g = shapely.Polygon([(u - 31.6, v - 33.8) for u, v in MALL]).difference(shapely.Polygon(ring(31.0)))
    g = max(shapely.get_parts(g), key=lambda q: q.area)
    r = _ring(g)
    _loft(M, S, r, r, 0, 7.5, HALL, "#a39c8f")
    _loft(M, S, r, r, 7.5, 27.0, STONEWORK, "#a39c8f")
    _roof(M, S, g, 27.0, fine, .7, 1.2, BLANK)
    for a, b in _edges(g) if fine else ():
        if shapely.Polygon(ring(31.0)).distance(shapely.Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) < 1:
            continue
        if math.dist(a, b) > 20:
            _porch(M, S, a, b, 15.0, 6.6, 5.0)
        W = Wall(M, S, a, b)
        W.box(0, W.L, 7.3, 8.1, 0, .5, BLANK)


STONEWORK = K.Front(bay=6.2, pier=3.2, storey=6.5, band=2.4, foot=1.0, deep=.6, sunk=0, bars=3, glass="#5f7d78")


def _frame(S, t, d, y):
    """A point on a side of a tower: x along it, z out of it, h up from y."""
    n, s = np.array([math.cos(t), math.sin(t)]), np.array([-math.sin(t), math.cos(t)])

    def P(x, h, z=0.0):
        p = S.w(*(n * (d + z) + s * x))
        return p[0], S.y + y + h, p[1]
    a, b = np.array(S.w(*n)), np.array(S.w(0, 0))
    return P, (float((a - b)[0]), 0.0, float((a - b)[1]))


def _plate(M, P, face, g, z0, z1, kind) -> None:
    """A flat piece on a wall with its rim."""
    for q in shapely.get_parts(g):
        for t in o_triangles(q):
            quad(M, [P(x, y, z1) for x, y in t], face, kind)
        for r in [q.exterior, *q.interiors]:
            c = np.array(r.coords)
            for a, b in zip(c, c[1:]):
                m = (a + b) / 2
                probe = np.array([(b - a)[1], -(b - a)[0]]) / max(math.dist(a, b), 1e-9) * .01
                if q.contains(shapely.Point(m + probe)):
                    probe = -probe
                n = np.array(P(*(m + probe), z0)) - np.array(P(*m, z0))
                quad(M, [P(*a, z0), P(*b, z0), P(*b, z1), P(*a, z1)], tuple(n), kind)


def _coin(M, S, t, d, y, r) -> None:
    P, face = _frame(S, t, d, y)
    disc = shapely.Point(0, 0).buffer(r, quad_segs=10)
    _plate(M, P, face, disc.difference(box(-r * .33, -r * .33, r * .33, r * .33)), -1.6, .5, SHEET)
    _plate(M, P, face, disc.difference(disc.buffer(-.7)), .5, .9, SHEET)
    _plate(M, P, face, box(-r * .33, -r * .33, r * .33, r * .33), -1.6, .0, IRON)


def _ruyi(M, S, t, d, y, w) -> None:
    """The cloud-shaped sign of good luck in the middle of each side, at the head of every eight floors."""
    P, face = _frame(S, t, d, y)
    g = shapely.union_all([shapely.Point(0, -1.6).buffer(2.3, quad_segs=5), shapely.Point(-w * .62, -.9).buffer(1.6, quad_segs=5), shapely.Point(w * .62, -.9).buffer(1.6, quad_segs=5), box(-w * .7, -1.4, w * .7, .9)])
    _plate(M, P, face, g, .0, 1.75, SHEET)


def _curl(M, S, c, e, y) -> None:
    """A dragon's head at a corner, as a scroll of steel that curls up and out."""
    s = np.array([-e[1], e[0]])
    line = [(-.6, 0), (2.6, .2), (3.7, 1.0), (4.0, 2.2), (3.4, 3.1), (2.4, 2.9), (1.4, 1.9), (-.6, 1.5)]
    P = lambda r, h, z: (*S.w(*(c + e * r + s * z))[:1], S.y + y + h, S.w(*(c + e * r + s * z))[1])
    m = shapely.Polygon(line)
    up = lambda r: np.array(S.w(*(c + s))) - S.w(*c)
    for z in (-.6, .6):
        for t in o_triangles(m):
            quad(M, [P(a, b, z) for a, b in t], (up(0)[0] * z, 0, up(0)[1] * z), SHEET)
    ew = np.array(S.w(*(c + e))) - S.w(*c)
    for (a, h), (b, k) in zip(line, line[1:] + line[:1]):
        n = np.array([k - h, a - b])  # (outward of a ring that runs against the clock)
        quad(M, [P(a, h, -.6), P(a, h, .6), P(b, k, .6), P(b, k, -.6)], (ew[0] * n[0], n[1] + 1e-6, ew[1] * n[0]), SHEET)


# ------------------------------------------------------------------------------------------------ One World Trade Center

SITE = [(44.0, -13.9), (-14.1, -43.8), (-44.0, 13.9), (14.1, 43.8)]
SMOOTH = K.Front(bay=1.52, pier=.05, storey=4.06, band=.42, foot=56.7, deep=.05, sunk=.3, bars=1, glass="#96abb9", bands="#9fb0ba")
BLADES = K.Front(bay=1.02, pier=.30, storey=4.2, band=.12, deep=.50, sunk=.6, bars=1, glass="#8195a0", bands="#8f9aa0")


def _trade(M, S, fine) -> None:
    """A cube at its foot; over it eight tall triangles, four that stand on their base and four on their point, up to a square turned an eighth."""
    low = _way(SITE)
    mids = (low + np.roll(low, -1, 0)) / 2
    y0, y1 = 56.7, 417.0
    _loft(M, S, low, low, 0, y0, BLADES, "#c0c8cc")
    if fine:
        _shelf(M, S, low, 20.0, .35, .6, .2); _shelf(M, S, low, y0 - .6, .3, .6, .3)
        for p, q in zip(low, np.roll(low, -1, 0)):
            _porch(M, S, p, q, 19.0, 9.0, 3.0)
    with wearing(M, PITCHED=(SMOOTH, "#b9c4ca", 0)):
        for i in range(4):
            a, b, m, m0 = low[i], low[(i + 1) % 4], mids[i], mids[i - 1]
            w = math.dist(a, b) / 2
            _skew(M, S, (a, b, m, m), y0, y1, (-w, w, 0, 0), m)
            w = math.dist(m0, m) / 2
            _skew(M, S, (a, a, m, m0), y0, y1, (0, 0, w, -w), a)
    for i in range(4):  # steel along the edges
        for m in (mids[i], mids[i - 1]):
            p, q = np.array([low[i][0], y0, low[i][1]]), np.array([m[0], y1, m[1]])
            f = lambda v: (S.w(v[0], v[2])[0], S.y + v[1], S.w(v[0], v[2])[1])
            _rod(M, f(p), f(q), .28 if fine else .4, SHEET)
    top = mids
    _loft(M, S, top, top, y1, y1 + 10, SMOOTH, "#b9c4ca")
    _lid(M, S, top, y1 + 6)
    for p, q in zip(np.roll(top, -1, 0), top):
        _wall(M, S, p * .985, q * .985, q * .985, p * .985, y1 + 6, y1 + 10, 0, 0, SHEET)
        _wall(M, S, q, p, p * .985, q * .985, y1 + 10, y1 + 10.01, 0, 0, SHEET)
    n = 36 if fine else 12
    for y, r in ((428, 15.5), (432, 17.0), (436, 18.0)) if fine else ((432, 17.0),):  # the ring that carries the aerials
        _tube(M, S, (0, 0), [(r - .7, y), (r, y), (r, y + .8), (r - .7, y + .8), (r - .7, y)], n)
    for i in range(12 if fine else 0):
        t = i * TAU / 12
        f = lambda r, y: (S.w(r * math.cos(t), 0)[0], S.y + y, S.w(0, r * math.sin(t))[1])
        _rod(M, f(15.0, 423), f(17.6, 436.5), .22, SHEET)
        _rod(M, f(17.0, 432.2), f(1.6, 452), .10, SHEET)
        _rod(M, f(2.0, 428.4), f(15.0, 428.4), .16, SHEET)
    _tube(M, S, (0, 0), [(3.2, y1 + 6), (3.0, 440), (2.2, 441), (2.1, 470), (1.7, 471), (1.6, 496), (1.2, 497), (1.1, 518), (.7, 519), (.6, 533), (.9, 534), (.9, 536.5), (.2, 537.5), (.05, 541.3)], 14 if fine else 5)
    for y in (448, 455, 462, 477, 484, 491, 503, 510) if fine else ():
        _tube(M, S, (0, 0), [(1.4, y), (2.5, y + .2), (2.5, y + .6), (1.4, y + .8)], 12)


# ------------------------------------------------------------------------------------------------

BUILD = {BURJ: _burj, PETRONAS: _petronas, SHANGHAI: _shanghai, FINANCE: _finance, JINMAO: _jinmao, TAIPEI: _taipei, TRADE: _trade}


def ground(which: str) -> list:
    if which == BURJ:
        g = shapely.union_all([*(shapely.Polygon(q) for q in WINGFOOT), shapely.Point(0, -1).buffer(36.5, quad_segs=6)])
    elif which == PETRONAS:  # (both, their round neighbours, and the ground between them under the bridge)
        g = shapely.union_all([*(shapely.Point(*c).buffer(29.3, quad_segs=4) for c, _ in TWINS), *(shapely.Point(*b).buffer(11.4, quad_segs=3) for b, _ in BUSTLE),
                               *(shapely.LineString([b, c]).buffer(6.4, cap_style="flat") for (c, _), (b, _) in zip(TWINS, BUSTLE)), shapely.LineString([c for c, _ in TWINS]).buffer(3)])
    elif which == TAIPEI:
        g = shapely.union_all([shapely.Polygon([(u - 31.6, v - 33.8) for u, v in MALL]), shapely.Polygon(_square(31.6, False))])
    elif which == JINMAO:
        g = shapely.union_all([box(-46, -9.1, 46, 9.1), box(-9.1, -46, 9.1, 46), box(-27.6, -27.6, 27.6, 27.6)])
    else:
        g = shapely.Polygon({SHANGHAI: _drop(0, 40)[0], FINANCE: EDGE, TRADE: SITE}[which])
    return _loop(g)


def raise_(M, S, fine: bool) -> None:
    BUILD[S.style["name"]](M, S, fine)
    M.F = [S.y if isinstance(s, K.Front) else f for s, f in zip(M.S, M.F)]  # (storeys are counted from the ground)

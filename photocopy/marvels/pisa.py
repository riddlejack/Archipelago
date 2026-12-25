"""Pisa's Square of Miracles: the bell tower that leans, the cathedral with four open galleries over its doors, and the round baptistery under a dome half tiles, half lead.
All three are of the same white marble with gray courses in it, and all three wear the same dress: blind arches below, and above them arches on small columns that stand free
before a wall in their shade. Where they stand and how broad they are is the map's; heights are the known ones, shared out as photographs show them."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, WHOLE, Wall, _slope, gablet, pinnacle, quad, saint, wearing
from ..buildings import triangles

TOWER, DUOMO, ROUND = "Torre di Pisa", "Cattedrale di Santa Maria Assunta", "Battistero di San Giovanni"
ROWS = [
    dict(name=TOWER, at=(43.723007, 10.396632), front=(43.7230066, 10.3965360), way=90.0),
    dict(name=DUOMO, at=(43.723287, 10.395733), front=(43.7232896, 10.3951099), way=90.4),
    dict(name=ROUND, at=(43.723268, 10.394198), front=(43.7232686, 10.3944131), way=270.0),
]

WHITE, PALE, GRAY, DARK, FAINT = "#dcd7cb", "#e6e2d8", "#a2a49f", "#6f7472", "#bdbbb2"  # marble, what is carved of it, its gray courses, inlay, and the tower's courses, that one hardly sees
LEAD, GREEN = "#a3a7a5", "#3f5147"
TAU = 2 * math.pi

R0, WELL = 7.74, 10.7  # the tower: half its breadth, and that of the stone basin it stands in
LOW, STOREY = 11.2, 6.05  # its ground storey, and one gallery
LEAN = math.radians(3.97)
R1, STEPS = 17.1, 20.0  # the baptistery, and the steps round it

WIDE, NAVE, LONG = 17.85, 6.75, 88.7  # the cathedral: half the breadth of its five aisles and of the high nave, and how far the choir's end wall lies from the front
ARM = 52.9, 78.0, 32.3  # the transept, from and to, and how far it reaches
CROSS = 65.4, 6.05  # its own high nave: the middle, half the breadth
APSE = 91.0, 8.3  # the great apse: its middle and radius
Y1, Y2, Y3, Y4, PEAK = 12.9, 18.5, 24.2, 29.4, 33.8  # the ledges of the front, one over each row of arches, and its tip
EAVE = 30.4


def wear(which: str) -> dict:
    return {BLANK: (K.STONE, WHITE, .42), TRIM: (K.STONE, PALE, WHOLE), GLASS: (K.PANE, "#23282b", 0), PITCHED: (K.METAL, LEAD, 0), LEVEL: (K.STONE, "#c9c3b6", .9), SHEET: (K.METAL, LEAD, 0),
            TIMBER: (K.METAL, GREEN, 0) if which == DUOMO else (K.WOOD, "#4a3324", .3), IRON: (K.METAL, "#3a3a38", 0), GILT: (K.GOLD, "#c9a24a", 0)}


def _ring(u, r, n=28):
    return [(u + r * math.cos(t), r * math.sin(t)) for t in np.arange(n) * TAU / n]


def ground(which: str) -> list:
    if which == TOWER:
        return _ring(R0, WELL)
    if which == ROUND:
        return _ring(R1 + .25, STEPS)
    return [(float(a), float(b)) for a, b in _plan().buffer(2.4, join_style="mitre").exterior.coords[:-1]]


def _plan():
    (a, b, r), (u, q) = ARM, APSE
    return shapely.union_all([shapely.box(0, -WIDE, LONG, WIDE), shapely.box(a, -r, b, r), shapely.Point(u, 0).buffer(q, quad_segs=6), shapely.box(LONG - 1, -q, u, q),
                              *(shapely.Point(CROSS[0], s * 30.4).buffer(6.4, quad_segs=6) for s in (-1, 1))])


# ------------------------------------------------------------------------------------------------ walls, flat ones and round ones

def rows(y0, y1, white=.8, gray=.3, up=0.0, tone=GRAY) -> list:
    """Courses of white and gray marble from y0 to y1, the first gray one `up` over the foot."""
    out, y, w = [], y0, up
    while y < y1 - 1e-6:
        for h, c in ((w, WHITE), (gray, tone)):
            if h > 0 and y < y1 - 1e-6:
                out.append((y, min(y + h, y1), c))
                y += h
        w = white
    return out


class Skin(Wall):
    """A wall in courses of two colours, as gothic.py's Wall; or one bent round a middle, `r` from it, where x runs along the curve from the bearing `turn`."""

    def __init__(self, M, S, p=None, q=None, c=None, r=0.0, turn=0.0, step=.5):
        self.c, self.r, self.turn, self.step = c, r, turn, step
        if c is None:
            super().__init__(M, S, p, q)
        else:
            self.M, self.S, self.L, self.plates = M, S, TAU * r, []

    def P(self, x, y, z=0.0):
        if self.c is None:
            return super().P(x, y, z)
        t, r = self.turn - x / self.r, self.r + z
        return self.c[0] + r * math.cos(t), self.S.y + y, self.c[1] + r * math.sin(t)

    def at(self, x: float) -> "Skin":
        """A flat stretch that touches it at x, its own x counted from there: what is carved is laid out on that."""
        W = Skin.__new__(Skin)
        W.M, W.S, W.L, W.plates, W.c, W.r, W.turn, W.step = self.M, self.S, 0.0, [], None, 0.0, 0.0, self.step
        if self.c is None:
            W.a, W.d, W.n, W.face = self.a + self.d * x, self.d, self.n, self.face
            return W
        t = self.turn - x / self.r
        W.n, W.d = np.array([math.cos(t), math.sin(t)]), np.array([math.sin(t), -math.cos(t)])
        W.a, W.face = np.array(self.c) + W.n * self.r, (float(W.n[0]), 0.0, float(W.n[1]))
        return W

    def _lay(self, xy, z, kind, out=1):
        """A flat piece in the wall's own plane; on a round one it bends, and is lit as round."""
        if self.c is None:
            f = self.face
            return quad(self.M, [self.P(x, y, z) for x, y in xy], (f[0] * out, 0, f[2] * out), kind)
        a = 0.0
        for (x0, y0), (x1, y1) in zip(xy, [*xy[1:], xy[0]]):
            a += x0 * y1 - x1 * y0
        if abs(a) < 1e-6:
            return
        xy = xy if a * out > 0 else xy[::-1]
        N = [(math.cos(t) * out, 0.0, math.sin(t) * out) for t in (self.turn - x / self.r for x, _ in xy)]
        self.M.face([self.P(x, y, z) for x, y in xy], N[0], kind, [(400 - x, 0.0) for x, _ in xy])
        self.M.N[-len(N):] = N

    def plate(self, g, z, back=None, kind=BLANK, xs=(0.0,), courses=None, inner=False, ends=True):
        """An outline with holes in it, its front at z and the sides of its openings back to `back`, at every one of xs. `inner`: it has a back that one sees; `ends`: and sides of its own."""
        flat = self.c is None
        for y0, y1, c in courses or [(-99, 999, None)]:
            q = g.intersection(shapely.box(-999, y0, 999, y1)) if courses else g
            if q.is_empty:
                continue
            x0, _, x1, _ = q.bounds
            cuts = [q] if flat else [q.intersection(shapely.box(self.step * i, -99, self.step * (i + 1), 999)) for i in range(math.floor(x0 / self.step + 1e-6), math.ceil(x1 / self.step - 1e-6))]
            T = [[(float(x), float(y)) for x, y in t] for k in cuts for p in shapely.get_parts(k) if p.geom_type == "Polygon" and p.area > 1e-4 for t in triangles(shapely.geometry.polygon.orient(p, 1.0))]
            with wearing(self.M, **({"BLANK": (K.STONE, c, .42)} if c else {})):
                for dx in xs:
                    for t in T:
                        t = [(x + dx, y) for x, y in t]
                        self._lay(t, z, kind)
                        if inner:
                            self._lay(t, back, kind, -1)
        if back is None:
            return
        x0, _, x1, _ = g.bounds
        for p in shapely.get_parts(g):
            if p.geom_type != "Polygon":
                continue
            p = shapely.geometry.polygon.orient(p, 1.0)
            for ring in (p.exterior, *p.interiors):
                line = [ring.coords[0]]
                for q0, q1 in zip(ring.coords, ring.coords[1:]):
                    if not flat and abs(q1[0] - q0[0]) > self.step * 1.01:
                        m = math.ceil(abs(q1[0] - q0[0]) / self.step)
                        line += [(q0[0] + (q1[0] - q0[0]) * i / m, q0[1] + (q1[1] - q0[1]) * i / m) for i in range(1, m)]
                    line.append(q1)
                for (a0, b0), (a1, b1) in zip(line, line[1:]):
                    if abs(a0 - a1) < 1e-6 and (abs(a0 - x0) < 1e-6 or abs(a0 - x1) < 1e-6) and (len(xs) > 1 or not ends):
                        continue  # (there the next one begins)
                    for dx in xs:
                        A, B, C, D = self.P(a0 + dx, b0, z), self.P(a1 + dx, b1, z), self.P(a1 + dx, b1, back), self.P(a0 + dx, b0, back)
                        d = self.at((a0 + a1) / 2 + dx).d
                        quad(self.M, [A, B, C, D], (d[0] * (b1 - b0), a0 - a1, d[1] * (b1 - b0)), kind)

    def flat(self, g, z, kind):
        self.plate(g, z, None, kind)


def arch(x, w, y0, y1, n=8):
    """An opening under a round arch: its foot and its top."""
    g = shapely.Point(x, y1 - w / 2).buffer(w / 2, quad_segs=n).intersection(shapely.box(x - w, max(y0, y1 - w / 2), x + w, y1 + 9))
    return g if y1 - w / 2 <= y0 + 1e-3 else shapely.union_all([shapely.box(x - w / 2, y0, x + w / 2, y1 - w / 2), g])


def hood(W, x, w, top, wide=.22, proud=.09, n=6, xs=(0.0,), z=0.0) -> None:
    """The moulding round an arch's head."""
    c = shapely.Point(x, top - w / 2)
    W.plate(c.buffer(w / 2 + wide, quad_segs=n).difference(c.buffer(w / 2 - .02, quad_segs=n)).intersection(shapely.box(x - 99, top - w / 2, x + 99, 999)), z + proud, z, TRIM, xs)


def lozenge(W, x, y, r, n=4, z=0.0) -> None:
    """A square on its corner, frame in frame, white and gray, as they are let into the heads of the arches; or with n more than 4 a wheel."""
    f = lambda k: shapely.Polygon([(x + r * k * math.cos(t), y + r * k * math.sin(t)) for t in np.arange(n) * TAU / n])
    dark = dict(BLANK=(K.STONE, DARK, WHOLE))
    W.plate(f(1).difference(f(.80)), z + .13, z, TRIM)
    with wearing(W.M, **dark):
        W.plate(f(.80).difference(f(.60)), z + .025, None)
    W.plate(f(.60).difference(f(.44)), z + .09, z, TRIM)
    with wearing(W.M, **dark):
        W.plate(f(.44).difference(f(.2)), z + .025, None)
    W.plate(f(.2), z + .05, z, TRIM)


def pillar(M, c, y0, y1, r, way=(1.0, 0.0), fine=True, sides=None, rich=False) -> None:
    o.column(M, c, y0, y1, r, "corinthian", way, sides or (10 if fine else 5), fine=fine, leaves=rich and fine)


SILL = [(0, 0), (.16, .02), (.22, .18), (.42, .26), (.50, .40), (.55, .44), (.55, .62), (0, .70)]  # a ledge: how far out, and how high, for one .7 high


def ledge(M, path, y, h=.7, out=1.0, closed=False) -> None:
    o.moulding(M, path, [(a * out, y - h + b * h / .7) for a, b in SILL], closed)


def rim(M, c, y, r, h=.7, out=1.0, sides=60, start=0.0, sweep=TAU, back=0.0) -> None:
    """The same round a drum. `back`: how far its top reaches in, to be a floor."""
    o.lathe(M, c, [*((r + a * out, y - h + b * h / .7) for a, b in SILL[:-1]), (r - back, y)], sides, TRIM, start, sweep, .3)


def teeth(W, y, h=.22, step=.5, out=.2, x0=0.0, x1=None, z=0.0) -> None:
    """Small blocks under a ledge."""
    x1 = W.L if x1 is None else x1
    n = max(1, round((x1 - x0) / step))
    for i in range(n):
        x = x0 + (x1 - x0) * (i + .5) / n
        V = W if W.c is None else W.at(x)
        V.box(*((x - step * .27, x + step * .27) if W.c is None else (-step * .27, step * .27)), y - h, y, z, z + out, TRIM)


def moved(M, since: int, A, b=(0, 0, 0)) -> None:
    """All corners from `since` on, turned or stretched."""
    A = np.asarray(A, float)
    P, N = np.asarray(M.P[since:], float) @ A.T + b, np.asarray(M.N[since:], float) @ np.linalg.inv(A)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    M.P[since:], M.N[since:] = [tuple(q) for q in P.tolist()], [tuple(q) for q in N.tolist()]


def blind(M, W, c0, c1, n, y0, spring, top, fine, deep=.34, pier=.62, what="wd", tall=(5.4, 1.35), courses=None, face=None, hoods=.24) -> None:
    """Blind arches between flat piers from c0 to c1 along a wall: n of them, in each what `what` says in turn: w a window, d a lozenge, r a wheel, p nothing."""
    b = (c1 - c0) / n
    w = b - pier
    head = spring + w / 2
    xs = [c0 + b * (i + .5) for i in range(n)]
    W.plate(shapely.box(-b / 2, y0, b / 2, top).difference(arch(0, w, y0 - 1, head, 8 if fine else 4)), 0, -deep, BLANK, xs)
    if fine:
        hood(W, 0, w, head, hoods, .10, 7, xs)
    wall, wins, doors = shapely.box(c0, y0, c1, top - .02), [], []
    high, broad = tall
    for i, x in enumerate(xs):
        k = what[i % len(what)]
        if k == "D":
            doors.append(x)
        if k == "w":
            wins.append((x, min(broad, w * .5), spring + w * .12 - high * .62, spring + w * .12))
    holes = shapely.union_all([arch(*q, 5) for q in wins])
    cut = shapely.union_all([holes, *(shapely.box(x - .8, .35, x + .8, 4.25) for x in doors)])
    W.plate(wall.difference(cut) if wins else wall, -deep, -deep - .6, BLANK, courses=(courses if fine else None) or None)
    if wins:
        W.plate(holes, -deep - .58, None, GLASS)
    for i, x in enumerate(xs):
        k, V = what[i % len(what)], W.at(x)
        if k == "D":
            door(V, 0, .45, 1.6, 3.8, fine, .3, -deep + .02, .45)
            V.plate(arch(0, 2.5, 4.75, 6.1).difference(arch(0, 1.8, 4.75, 5.75)), -deep + .3, -deep, TRIM)
        if k in "drD" and fine:
            lozenge(V, 0, spring + w * .06, w * .36, 16 if k == "r" else 4, -deep)
        if k == "w" and fine:
            q = next(q for q in wins if q[0] == x)
            hood(V, 0, q[1] + .1, q[3] + .05, .2, .10, 6, z=-deep)
    for i in range(n + 1):  # what the arches spring from, and the piers' feet
        V = W.at(c0 + b * i)
        a0, a1 = (-pier / 2 if i else 0), (pier / 2 if i < n else 0)
        V.box(a0 - (.07 if i else 0), a1 + (.07 if i < n else 0), spring - .34, spring, -deep, .10, TRIM)
        if fine and y0 < 1:
            V.box(a0 - (.08 if i else 0), a1 + (.08 if i < n else 0), y0, y0 + .75, -deep, .12, TRIM, top=.1)


def gallery(M, W, c0, c1, n, y0, y1, fine, r=.17, rise=4.1, z=-.16, half=.21, sides=None, ends=True, face=.42) -> None:
    """Arches on columns that stand free, from c0 to c1 along a wall. Behind them it is hollow: whoever calls puts the wall there. `rise`: how high the columns are, over y0."""
    b = (c1 - c0) / n
    w = b - r * 2.5
    spring = y0 + rise + (.24 if fine else 0)
    xs = [c0 + b * (i + .5) for i in range(n)]
    cut = arch(0, w, spring - 1, spring + w / 2, 5 if fine else 3)
    W.plate(shapely.box(-b / 2, spring, b / 2, y1).difference(cut), z + half, z - half, BLANK, xs, inner=True)
    if fine:
        hood(W, 0, w, spring + w / 2, min(.17, r), .06, 5, xs, z + half)
    for i in range(0 if ends else 1, n + (1 if ends else 0)):
        V = W.at(c0 + b * i)
        c = V.P(0, 0, z)[::2]
        pillar(M, c, W.S.y + y0, W.S.y + y0 + rise, r, tuple(V.d), fine, sides)
        if fine:
            V.box(-r * 1.45, r * 1.45, y0 + rise, spring + .01, z - half * 1.05, z + half * 1.15, TRIM)


def door(W, x, y0, w, h, fine, frame=.42, z=0.0, deep=.5, panels=4, lunette=True) -> None:
    """Two leaves of bronze in panels in a square frame, and a half round picture over it. The wall is open there."""
    M = W.M
    W.plate(shapely.box(x - w / 2, y0, x + w / 2, y0 + h), z - deep, None, TIMBER)
    if fine:
        for s in (-1, 1):
            for i in range(panels):
                a, b = y0 + .15 + (h - .3) * i / panels, y0 + .15 + (h - .3) * (i + 1) / panels - .1
                for q in (0, 1):
                    u = x + s * (w * .055 + q * w * .215)
                    W.box(min(u, u + s * w * .19), max(u, u + s * w * .19), a, b, z - deep, z - deep + .07, TIMBER)
        W.box(x - .05, x + .05, y0, y0 + h, z - deep, z - deep + .1, TIMBER)
    for s in (-1, 1):
        W.box(*sorted((x + s * (w / 2 - .03), x + s * (w / 2 + frame))), y0, y0 + h, z - deep, z + .12, TRIM)
    W.box(x - w / 2 - frame, x + w / 2 + frame, y0 + h - .03, y0 + h + frame, z - deep, z + .12, TRIM)
    W.box(x - w / 2 - frame - .15, x + w / 2 + frame + .15, y0 + h + frame, y0 + h + frame + .22, z, z + .32, TRIM)


# ------------------------------------------------------------------------------------------------ the tower

def _tower(M, S, fine) -> None:
    c, y = S.w(R0, 0), S.y
    west, since = math.atan2(-S.e[1], -S.e[0]), len(M.P)
    round_ = lambda r, step=.42: Skin(M, S, c=c, r=r, turn=west, step=step if fine else step * 2)
    # the ground storey: fifteen blind arches on half columns, a lozenge in each head
    n = 15
    W = round_(R0)
    b = W.L / n
    xs = [b * (i - n // 2) for i in range(n)]
    spring, w = 8.55, b - .74
    head = spring + .15 + w / 2
    W.plate(shapely.box(-b / 2, spring, b / 2, 10.6).difference(arch(0, w, spring - 1, head)), 0, -.34, BLANK, xs)
    hood(W, 0, w, head, .24, .10, 7, xs)
    dw, dh = 1.25, 2.9
    back = shapely.box(-b / 2, -1.6, b / 2, 10.58)
    own = rows(-1.6, 10.6, 1.05, .26, 2.9, FAINT) if fine else None
    W.plate(back, -.34, None, BLANK, [x for x in xs if x], own)
    W.plate(back.difference(shapely.box(-dw / 2, .65, dw / 2, .75 + dh)), -.34, -1.0, BLANK, courses=own)
    D = W.at(0)
    door(D, 0, .75, dw, dh, fine, .3, -.30, .5, 5)
    if fine:
        hood(D, 0, dw + .4, 5.05, .25, .22, z=-.34)
        with wearing(M, BLANK=(K.STONE, DARK, WHOLE)):
            D.plate(arch(0, dw + .4, 4.17, 5.05), -.27)
        for x in xs:
            lozenge(W.at(x), 0, spring + .1, .98, 4, -.32)
    for x in xs:
        V = W.at(x + b / 2)
        pillar(M, V.P(0, 0, .02)[::2], y + .7, y + spring, .37, tuple(V.d), fine, 14 if fine else 6, True)
        V.box(-.42, .42, spring - .02, spring + .17, -.3, .30, TRIM)
    o.lathe(M, c, [(8.35, y - 1.6), (8.35, y + .22), (8.18, y + .28), (8.18, y + .52), (8.02, y + .58), (8.02, y + .72), (7.3, y + .74)], 60 if fine else 30, TRIM, crease=.3)
    if fine:
        teeth(W, 10.66, .2, .42, .22, 0, W.L)
    # six galleries of thirty columns, the wall with the stair in it behind them
    n, ring, side = 30, 7.42, 60 if fine else 30
    G = round_(ring, .3)
    for i in range(6):
        y0 = LOW + STOREY * i
        rim(M, c, y + y0, R0 - .1, .6, .95, side, back=2.1)
        gallery(M, G, -G.L / 2 / n, G.L * (1 - .5 / n), n, y0 + .02, y0 + STOREY - .58, fine, .165, 4.0, half=.2, ends=False)
        V = G.at(-G.L / 2 / n)  # (the last column of the ring)
        pillar(M, V.P(0, 0, -.16)[::2], y + y0 + .02, y + y0 + 4.02, .165, tuple(V.d), fine)
        if fine:
            V.box(-.24, .24, y0 + 4.02, y0 + 4.27, -.37, .07, TRIM)
        for a, e, tone in rows(y0, y0 + STOREY - .5, 1.5, .24, 1.3, FAINT) if fine else [(y0, y0 + STOREY - .5, WHITE)]:
            with wearing(M, BLANK=(K.STONE, tone, .38)):
                o.lathe(M, c, [(6.12, y + a), (6.12, y + e)], 40 if fine else 20, BLANK)
        o.lathe(M, c, [(6.0, y + y0 + STOREY - .57), (7.75, y + y0 + STOREY - .58)], side, BLANK)  # its ceiling
        for k in (.6 + i * 1.7, 3.6 + i * 1.7):  # the ways out of the stair
            T = Skin(M, S, c=c, r=6.12, turn=west - k).at(0)
            T.plate(arch(0, .8, y0 + .03, y0 + 2.2), .03, None, GLASS)
            if fine:
                T.plate(arch(0, 1.2, y0 + .03, y0 + 2.4).difference(arch(0, .8, y0, y0 + 2.2)), .08, 0, TRIM)
    _belfry(M, S, c, west, LOW + 6 * STOREY, fine)
    # and the whole of it leans to the south, a hand's breadth in every metre and a half
    s, k = math.sin(LEAN), math.cos(LEAN)
    A, m = np.array([[1, 0, 0], [0, k, -s], [0, s, k]]), np.array([c[0], y, c[1]])
    moved(M, since, A, m - A @ m)
    o.lathe(M, c, [(WELL, y - .5), (WELL, y + .30), (WELL - .08, y + .38), (WELL - .5, y + .38), (WELL - .58, y + .30), (WELL - .58, y + .06), (7.0, y + .05)], 48, LEVEL, crease=.3)


def _belfry(M, S, c, west, y0, fine) -> None:
    """The house of the bells, narrower than what is under it: six great arches with a bell in each, six small ones between, twelve columns before the piers."""
    y, r, top = S.y, 5.65, y0 + 6.3
    rim(M, c, y + y0, R0 - .1, .6, .95, 60 if fine else 30, back=7.0)
    W = Skin(M, S, c=c, r=r, turn=west, step=.4)
    big, small = W.L / 10, W.L / 15
    XS = [(big + small) * i for i in range(6)]
    stripes = rows(y0, top, .55, .24, .5, "#b0b0a9") if fine else None
    W.plate(shapely.box(-big / 2, y0, big / 2, top).difference(arch(0, 2.15, y0 + .75, y0 + 4.6)), 0, -.95, BLANK, XS, stripes, inner=True)
    mid = [x + (big + small) / 2 for x in XS]
    W.plate(shapely.box(-small / 2, y0, small / 2, top).difference(arch(0, .95, y0 + 1.9, y0 + 4.4)), 0, -.95, BLANK, mid, stripes, inner=True)
    hood(W, 0, 2.15, y0 + 4.6, .26, .10, 7, XS)
    hood(W, 0, .95, y0 + 4.4, .2, .10, 5, mid)
    o.lathe(M, c, [(r + .34, y + y0), (r + .34, y + y0 + .4), (r + .2, y + y0 + .5), (r - .1, y + y0 + .52)], 48, TRIM, crease=.3)
    for x in XS:
        for s in (-1, 1):
            V = W.at(x + s * big / 2)
            pillar(M, V.P(0, 0, .22)[::2], y + y0 + .5, y + y0 + 5.15, .17, tuple(V.d), fine)
            V.box(-.27, .27, y0 + 5.15, y0 + 5.4, 0, .5, TRIM)
        if fine:
            p = W.P(x, 0, -.5)[::2]
            with wearing(M, IRON=(K.METAL, "#4f5a4c", 0)):
                o.lathe(M, p, [(.62, y + y0 + 1.75), (.55, y + y0 + 1.95), (.42, y + y0 + 2.4), (.36, y + y0 + 2.75), (.22, y + y0 + 2.92), (0, y + y0 + 2.95)], 12, IRON)
                M.box(p, W.at(x).d, (1.2, .09), y + y0 + 2.95, y + y0 + 3.15, IRON)
    n = 48  # little arches under the ledge, as a frill
    b = W.L / n
    W.plate(shapely.box(-b / 2, y0 + 5.4, b / 2, top).difference(arch(0, b * .66, y0 + 5, y0 + 5.85, 3)), .30, 0, TRIM, [b * i for i in range(n)])
    rim(M, c, y + top + .7, r + .30, .72, 1.0, 48, back=r + .2)
    o.lathe(M, c, [(0, y + top - .1), (r - .8, y + top - .1)], 24, BLANK)
    o.lathe(M, c, [(r + .2, y + top + .66), (0, y + top + .66)], 24, LEVEL)
    for a, at, n in ((R0 + .12, y0, 40), (r + .55, top + .7, 28)):  # rails of iron, for those who climbed up
        for h in (.55, 1.1):
            o.lathe(M, c, [(a, y + at + h - .025), (a + .05, y + at + h), (a, y + at + h + .025), (a - .05, y + at + h), (a, y + at + h - .025)], n, IRON, crease=3)
        for t in np.arange(n) * TAU / n if fine else ():
            M.box((c[0] + a * math.cos(t), c[1] + a * math.sin(t)), (math.cos(t), math.sin(t)), (.022, .022), y + at, y + at + 1.1, IRON)
    m = S.w(R0 + 1, -2.0)
    o.lathe(M, m, [(.06, y + top + .7), (.045, y + top + 5.2), (0, y + top + 5.3)], 6, IRON)


# ------------------------------------------------------------------------------------------------ the baptistery

def _baptistery(M, S, fine) -> None:
    c, y = S.w(R1 + .25, 0), S.y
    east, side = math.atan2(-S.e[1], -S.e[0]), 60 if fine else 40
    round_ = lambda r, step=.6: Skin(M, S, c=c, r=r, turn=east, step=step if fine else step * 2)
    foot = .6
    o.lathe(M, c, [q for i in range(4) for q in ((STEPS - .75 * i, y - .5 if not i else y + .15 * i), (STEPS - .75 * i, y + .15 * (i + 1)))] + [(R1 - 1, y + foot)], side, LEVEL, crease=.3)
    o.lathe(M, c, [(R1 + .62, y + foot), (R1 + .62, y + 1.15), (R1 + .4, y + 1.3), (R1 + .4, y + 1.5), (R1 - .6, y + 1.6)], side, TRIM, crease=.3)
    # twenty blind arches on half columns; under four of them a door
    n, W = 20, round_(R1)
    b = W.L / n
    spring, w = 9.75, b - .95
    head = spring + .2 + w / 2
    xs = [b * i for i in range(n)]
    W.plate(shapely.box(-b / 2, spring, b / 2, 13.2).difference(arch(0, w, spring - 1, head, 9)), 0, -.5, BLANK, xs)
    hood(W, 0, w, head, .34, .14, 9, xs)
    back, own = shapely.box(-b / 2, 0, b / 2, 13.18), rows(0, 13.2, 1.15, .28, 2.2) if fine else None
    win = [arch(0, 1.0, 6.6, 9.9), arch(0, 1.35, 6.3, 9.6)]
    lit = [x for i, x in enumerate(xs) if i % 5]
    W.plate(back.difference(win[0]), -.5, -1.2, BLANK, lit, own)
    W.plate(win[0], -1.15, None, GLASS, lit)
    hood(W, 0, 1.0, 9.9, .28, .12, 6, lit, -.5)
    for i, x in enumerate(xs):
        V = W.at(x + b / 2)
        pillar(M, V.P(0, 0, .10)[::2], y + 1.3, y + spring, .46, tuple(V.d), fine, 14 if fine else 6, True)
        V.box(-.6, .6, spring - .02, spring + .22, -.45, .5, TRIM)
        if i % 5 == 0:
            g = not i  # the one to the cathedral is the great one
            dw, dh = (3.1, 6.2) if g else (2.3, 5.2)
            W.plate(back.difference(shapely.box(-dw / 2, foot - .1, dw / 2, foot + dh)), -.5, -1.4, BLANK, [x], own)
            D = W.at(x)
            door(D, 0, foot, dw, dh, fine, .5, -.42, .7, 4)
            r = dw + .9
            D.plate(arch(0, r + .8, foot + dh + .72, foot + dh + .72 + r / 2 + .4).difference(arch(0, r, foot + dh, foot + dh + .72 + r / 2)), -.05, -.5, TRIM)
            with wearing(M, BLANK=(K.STONE, GRAY, WHOLE)):
                D.plate(arch(0, r, foot + dh + .72, foot + dh + .72 + r / 2), -.40)
            if g:
                saint(M, D.P(0, 0, -.2)[::2], y + foot + dh + .75, 1.45, D.n, 0, "f")
                for s in (-1, 1):
                    pillar(M, D.P(s * 2.02, 0, .05)[::2], y + foot, y + foot + dh + .4, .24, tuple(D.d), fine, 12, True)
    if fine:
        teeth(W, 13.05, .22, .55, .28)
    rim(M, c, y + 13.75, R1, .72, 1.15, side, back=2.2)
    # sixty columns with an arch from each to the next
    y0, n = 13.77, 60
    G = round_(R1 - .02, .45)
    gallery(M, G, G.L / 40, G.L * (1 + 1 / 40), n, y0, y0 + 5.7, fine, .19, 4.0, -.2, .25, ends=False)
    V = G.at(G.L / 40)
    pillar(M, V.P(0, 0, -.2)[::2], y + y0, y + y0 + 4.0, .19, tuple(V.d), fine)
    V.box(-.28, .28, y0 + 4.0, y0 + 4.25, -.45, .1, TRIM)
    inner = round_(16.0, .7)
    slots = [arch(0, 1.0, y0 + .4, y0 + 3.9)]
    ib = inner.L / 20
    inner.plate(shapely.box(-ib / 2, y0, ib / 2, y0 + 5.7).difference(slots[0]), 0, -.5, BLANK, [ib * (i + .5) for i in range(20)], rows(y0, y0 + 5.8, .75, .26, .5) if fine else None)
    inner.plate(slots[0], -.45, None, GLASS, [ib * (i + .5) for i in range(20)])
    o.lathe(M, c, [(15.9, y + y0 + 5.7), (R1 - .05, y + y0 + 5.69)], side, BLANK)
    rim(M, c, y + y0 + 6.3, R1 - .02, .62, .8, side, back=1.6)
    _crown(M, S, c, round_, y0 + 6.3, fine)
    _dome(M, S, c, east, fine)


def _crown(M, S, c, round_, y0, fine) -> None:
    """Over the gallery thirty gables with a head in each and a little house with a spire between every two; behind them the wall with its windows, and gables over those."""
    y, side = S.y, 60 if fine else 40
    F = round_(R1 - .12)
    b = F.L / 30
    for i in range(30):
        V = F.at(b * (i + .25))
        if fine:
            gablet(V, 0, b * .40, y0 + .05, 3.5, -.3, .05, 5, True, False)
            hood(V, 0, 1.3, y0 + 1.75, .16, .16, 6)
            with wearing(M, BLANK=(K.STONE, DARK, WHOLE)):
                V.plate(arch(0, 1.3, y0 + .25, y0 + 1.75), -.05)
            saint(M, V.P(0, 0, .02)[::2], y + y0 + .22, 1.35, V.n, i, "t")
        else:
            V.plate(shapely.Polygon([(-b * .4, y0), (b * .4, y0), (0, y0 + 3.4)]), .05, -.3, TRIM, inner=True)
        Q = F.at(b * (i + .75))
        q = Q.P(0, 0, -.12)[::2]
        u, v = _uv(S, q)
        turn = math.atan2(*_uv(S, np.array(S.c) + Q.n)[::-1])
        if fine:
            for e, f in ((-1, -1), (-1, 1), (1, 1), (1, -1)):  # open below, with somebody standing in it
                o.lathe(M, Q.P(e * .26, 0, -.12 + f * .26)[::2], [(.075, y + y0), (.06, y + y0 + 2.35)], 6, TRIM)
            M.box(q, tuple(Q.d), (.17, .17), y + y0, y + y0 + 2.3, BLANK)
        pinnacle(M, S, u, v, .62, y0 + 2.3, 3.9, .22, 3 if fine else 0, turn)
    # the drum
    r, top = 15.95, y0 + 9.3
    W, n = round_(r), 20
    b = W.L / n
    xs = [b * (i + .5) for i in range(n)]
    win = arch(0, 1.7, y0 + 3.9, y0 + 7.4)
    W.plate(shapely.box(-b / 2, y0 - .1, b / 2, top).difference(win), 0, -.7, BLANK, xs, rows(y0 - .1, top, .85, .28, 1.0) if fine else None)
    W.plate(win, -.65, None, GLASS, xs)
    W.plate(win.difference(shapely.union_all([arch(s * .42, .66, y0 + 3.9, y0 + 6.5, 4) for s in (-1, 1)] + [shapely.Point(0, y0 + 6.75).buffer(.27, 3)])), -.40, -.55, TRIM, xs)
    hood(W, 0, 1.7, y0 + 7.4, .3, .16, 7, xs)
    rim(M, c, y + y0 + 3.7, r, .45, .6, side)
    for x in xs:
        V = W.at(x)
        for s in (-1, 1):
            V.box(s * 1.5 - .2, s * 1.5 + .2, y0 + 3.7, y0 + 6.7, 0, .25, TRIM)
        if fine:
            gablet(V, 0, b * .44, y0 + 7.0, 4.1, -.05, .38, 4)
        else:
            V.plate(shapely.Polygon([(-b * .4, y0 + 7), (b * .4, y0 + 7), (0, y0 + 11)]), .35, -.1, TRIM, inner=True)
        q = _uv(S, W.at(x + b / 2).P(0, 0, .15)[::2])
        k = W.at(x + b / 2).n
        W.at(x + b / 2).box(-.2, .2, y0 + 3.7, y0 + 6.42, 0, .34, TRIM)
        pinnacle(M, S, *q, .62, y0 + 6.4, 5.6, .38, 3 if fine else 0, math.atan2(*_uv(S, np.array(S.c) + k)[::-1]))
    rim(M, c, y + top, r, .5, .6, side, back=1.2)


def _uv(S, q):
    d = np.asarray(q, float) - S.c
    return float(d @ S.e), float(d @ np.array([-S.e[1], S.e[0]]))


def _dome(M, S, c, east, fine) -> None:
    """Round and full below, then a stump of a steep cone and a small cap on that: the cone was there first, and once open. Red tiles to the sea, lead to the cathedral."""
    y, y0, r = S.y, 28.9, 15.5
    k = math.acos(5.3 / r)
    bowl = [(r * math.cos(t), y + y0 + 15.0 * math.sin(t) / math.sin(k)) for t in np.linspace(0, k, 14 if fine else 7)]
    cone, cap = [(5.3, y + 43.9), (3.9, y + 50.4)], 50.4
    a = east - math.radians(75)  # (north, east and south it is lead: from the south one sees half and half)
    for start, look in ((a, (K.METAL, "#8b8682", 0)), (a + math.pi, (K.TILE, "#8c5442", .34))):
        with wearing(M, SHEET=look):
            for p in (bowl, cone):
                o.lathe(M, c, p, 36 if fine else 18, SHEET, start, math.pi, 1)
    for p, w in ((bowl, .34), (cone, .22)):
        o.great_ribs(M, c, p, 12, w, .2, TRIM, a) if fine else o.ribs(M, c, p, 12, w, TRIM, a)
        for i in range(12 if fine else 0):  # with leaves up them
            t, q = a + i * TAU / 12, np.array(p)
            s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
            for v in np.arange(.5, s[-1], .85):
                e, h = np.interp(v, s, q[:, 0]) + .2, np.interp(v, s, q[:, 1])
                o.lathe(M, (c[0] + e * math.cos(t), c[1] + e * math.sin(t)), [(.05, h - .05), (.16, h + .16), (0, h + .34)], 5, TRIM)
    o.lathe(M, c, [(5.6, y + 43.5), (5.7, y + 43.9), (5.2, y + 44.15)], 36, TRIM)
    o.lathe(M, c, [(4.0, y + cap - .3), (4.45, y + cap), (4.45, y + cap + .25), (4.1, y + cap + .35)], 36, TRIM, crease=.3)
    with wearing(M, SHEET=(K.METAL, "#8b8682", 0)):
        o.lathe(M, c, [(4.15 * math.cos(t), y + cap + .3 + 2.5 * math.sin(t)) for t in np.linspace(0, math.pi / 2, 8)], 24, SHEET)
    for i in range(6 if fine else 0):  # little houses that let light in under it
        t = a + (2 * i + .5) * TAU / 12
        h, e = 34.0, 14.55
        W = Skin(M, S, c=c, r=e, turn=t).at(0)
        W.plate(shapely.box(-.85, h - 1.6, .85, h + 2.4).difference(arch(0, .95, h, h + 2.0)), 0, -2.6, TRIM)
        W.plate(arch(0, .95, h, h + 2.0), -.4, None, GLASS)
        gablet(W, 0, 1.0, h + 2.2, 1.7, -.3, .1, 3)
        top = [W.P(x, yy, z) for x, yy, z in ((-1.0, h + 2.2, .1), (0, h + 3.8, .1), (0, h + 3.8, -2.6), (-1.0, h + 2.2, -2.6))]
        quad(M, top, (-W.d[0], 1, -W.d[1]), TRIM)
        quad(M, [W.P(x, yy, z) for x, yy, z in ((1.0, h + 2.2, .1), (0, h + 3.8, .1), (0, h + 3.8, -2.6), (1.0, h + 2.2, -2.6))], (W.d[0], 1, W.d[1]), TRIM)
        for s in (-1, 1):
            pinnacle(M, S, *_uv(S, W.P(s * 1.05, 0, -.1)[::2]), .34, h, 3.9, .5, 2)
    o.lathe(M, c, [(.5, y + cap + 2.7), (.5, y + cap + 3.0), (.3, y + cap + 3.1)], 10, TRIM, crease=.3)
    with wearing(M, TRIM=(K.METAL, "#5d7f6d", 0)):
        saint(M, c, y + cap + 3.05, 2.1, -S.e, 1, "f")


# ------------------------------------------------------------------------------------------------ the cathedral

def _leads(M, S, fine) -> None:
    """Roofs of pale lead, with a roll at every seam."""
    (a0, a1, r), (m, h) = ARM, CROSS
    lean = lambda pts: _slope(M, S, pts, PITCHED)
    e, t = Y2 + .02, 22.9  # the aisles' roofs: at the eaves and where they meet the high walls
    for s in (1, -1):
        for u0, u1 in ((.3, m - h), (m + h, LONG)):
            lean([((u0, s * (WIDE + .5)), e), ((u1, s * (WIDE + .5)), e), ((u1, s * NAVE), t), ((u0, s * NAVE), t)])
        k, q = (t - e) / (WIDE + .5 - NAVE), 21.2
        for u, w in ((a0 - .5, m - h), (a1 + .5, m + h)):  # the arms' aisles, up to where they meet the nave's
            lean([((u, s * NAVE), e), ((u, s * (r + .1)), e), ((w, s * (r + .1)), q), ((w, s * NAVE), q)])
        lean([((m - h - .5, s * NAVE), 26.4), ((m - h - .5, s * (r + .1)), 26.4), ((m, s * (r + .1)), 29.0), ((m, s * NAVE), 29.0)])
        lean([((m + h + .5, s * NAVE), 26.4), ((m + h + .5, s * (r + .1)), 26.4), ((m, s * (r + .1)), 29.0), ((m, s * NAVE), 29.0)])
        for u0, u1, y0, y1 in ((.3, m + 3, EAVE, 33.3), (m + 3, LONG, 28.2, 31.1)):
            lean([((u0, s * (NAVE + .5)), y0), ((u1, s * (NAVE + .5)), y0), ((u1, 0), y1), ((u0, 0), y1)])
        if fine:
            with wearing(M, BLANK=(K.METAL, "#b3b6b3", 0)):
                roll = lambda p, q: M.bar((*S.w(*p[0])[:1], S.y + p[1] + .02, S.w(*p[0])[1]), (S.w(*q[0])[0], S.y + q[1] + .02, S.w(*q[0])[1]), .07, .07, K.HEWN, BLANK)
                for u in np.arange(1.0, LONG, .9):
                    if not a0 - .5 < u < a1 + .5:
                        roll(((u, s * (WIDE + .5)), e), ((u, s * NAVE), t))
                    if abs(u - m) > 9:
                        y0, y1 = (EAVE, 33.3) if u < m else (28.2, 31.1)
                        roll(((u, s * (NAVE + .5)), y0), ((u, 0), y1))
                for v in np.arange(NAVE + .6, r, .9):
                    for f in (-1, 1):
                        roll(((m + f * (h + .5), s * v), 26.4), ((m, s * v), 29.0))
                        roll(((a0 - .5 if f < 0 else a1 + .5, s * v), e), ((m + f * h, s * v), q))


def _walls(M, S, fine) -> None:
    """The long sides, the arms and the choir: blind arches with a window and a lozenge by turns, a storey of flat piers over them, and the high walls behind."""
    (a0, a1, r), (m, h) = ARM, CROSS
    top = Y1 - .6
    stripes = rows(.4, 7.0, 1.5, .2, 1.2) + rows(7.0, top, .55, .3, .3)
    path, plan = [(0, WIDE), (a0, WIDE), (a0, r), (a1, r), (a1, WIDE), (LONG, WIDE), (LONG, -WIDE), (a1, -WIDE), (a1, -r), (a0, -r), (a0, -WIDE), (0, -WIDE)], []
    for p, q in zip(path, path[1:]):
        L = math.dist(p, q)
        if abs(p[0] - q[0]) < .1 and abs(p[0] - LONG) < .1:  # each side of the apse
            n = [(0, WIDE - APSE[1], 2), (WIDE + APSE[1], 2 * WIDE, 2)]
        elif abs(p[1]) == r and abs(q[1]) == r:
            n = [(0, 6.4, 2), (L - 6.4, L, 2)]
        else:
            n = [(0, L, max(2, round(L / 3.4)))]
        plan.append((p, q, n))
    for p, q, runs in plan:
        W = Skin(M, S, p, q)
        for c0, c1, n in runs:
            a = 1.1 if W.L > 20 and (c0, c1) == (0, W.L) and p[0] * q[0] == 0 else .55  # (the corner by the front is broader)
            x0, x1 = c0 + (a if p[0] == 0 or c0 == 0 else .0), c1 - (a if q[0] == 0 or c1 == W.L else .0)
            for g0, g1 in ((c0, x0), (x1, c1)):
                if g1 - g0 > .01:
                    W.plate(shapely.box(g0, S.low, g1, top), 0, -.9, BLANK, courses=rows(S.low, top, .85, .3, 1.8) if fine else None, ends=False)
                    x = g1 if g0 == 0 else g0  # (its flank in the first arch)
                    quad(M, [W.P(x, S.low, 0), W.P(x, S.low, -.4), W.P(x, top, -.4), W.P(x, top, 0)], W.d * (1 if g0 == 0 else -1) @ np.array([[1, 0, 0], [0, 0, 1]]), BLANK)
            blind(M, W, x0, x1, n, .35, 9.1 if (x1 - x0) / n > 3 else 9.35, top, fine, courses=stripes, what="dwdD" if p[0] == q[0] == a0 and q[1] > WIDE else "Ddwd" if p[0] == q[0] == a1 and p[1] > WIDE else "wd" if n != 2 else "dw")
        # the storey over it: twice as many piers, a window in every other field
        y0, y1 = Y1, Y2 - .55
        n = max(2, round(W.L / 1.75))
        n += n % 2
        b = W.L / n
        wins = [(b * (i + .5), .75, y0 + 1.75, y0 + 4.2) for i in range(1, n, 2)]
        holes = shapely.union_all([shapely.box(x - w / 2, c, x + w / 2, d) for x, w, c, d in wins])
        W.plate(shapely.box(0, y0, W.L, y1).difference(holes), 0, -.5, BLANK, courses=rows(y0, y1, .42, .34, .3) if fine else None, ends=False)
        W.plate(holes, -.45, None, GLASS)
        for i in range(n + 1):
            x = min(max(b * i, .2), W.L - .2)
            W.box(x - .17, x + .17, y0, y1, 0, .2, TRIM)
            if fine:
                W.box(x - .24, x + .24, y1 - .3, y1, 0, .28, TRIM)
            if fine and i < n and i % 2 == 0:
                lozenge(W, b * (i + .5), y0 + 3.75, .44, 4 if i % 4 else 12)
        if fine:
            teeth(W, top + .06, .2, .6, .22)
            teeth(W, y1 + .06, .18, .55, .2)
    at = [S.w(*q) for q in path]
    ledge(M, at, S.y + Y1, .66, .95)
    ledge(M, at, S.y + Y2 + .02, .62, .95)
    _high(M, S, fine)


def _high(M, S, fine) -> None:
    """The walls of the high naves: slim blind arches, a window in every other one."""
    (a0, a1, r), (m, h) = ARM, CROSS

    def wall(p, q, y0, y1, n, drop=.5):
        W = Skin(M, S, p, q)
        blind(M, W, 0, W.L, n, y0, y1 - 2.0, y1 - drop, fine, .16, .34, "wd", (3.3, .85), rows(y0, y1, .45, .32, .3), hoods=.16)
        if fine:
            teeth(W, y1 - .42, .18, .5, .2)
        ledge(M, [S.w(*p), S.w(*q)], S.y + y1, .5, .85)
        for x in np.arange(.8, W.L, 2.2) if fine else ():  # and small knobs along the eaves
            o.lathe(M, W.P(x, 0, .3)[::2], [(.16, S.y + y1), (.10, S.y + y1 + .12), (.17, S.y + y1 + .34), (0, S.y + y1 + .52)], 6, TRIM, crease=1.2)

    for s in (1, -1):
        run = lambda a, b, v: ((a, v), (b, v)) if s > 0 else ((b, -v), (a, -v))
        wall(*run(1.55, m - h, NAVE), 21.5, EAVE, 24)
        wall(*run(m + h, LONG, NAVE), 21.5, 28.2, 8)
        for k in (-1, 1):
            u = m + k * h
            p, q = (u, s * NAVE), (u, s * r)
            wall(*((p, q) if (k < 0) == (s > 0) else (q, p)), 20.2, 26.4, 11)
        # over the crossing the nave's wall goes on, up to its own roof
        V = Skin(M, S, *run(m - h - .1, m + 3, NAVE))
        V.plate(shapely.box(0, 25, V.L, EAVE), 0, None, BLANK, courses=rows(25, EAVE, .45, .32, .1) if fine else None)
        ledge(M, [S.w(*q) for q in run(m - h - .1, m + 3, NAVE)], S.y + EAVE, .5, .85)
    for u, n, y0, y1, q in ((m + 3, 1, 27.0, EAVE, 33.4),):  # where the nave ends and the choir's lower roof begins
        W = Skin(M, S, (u, NAVE), (u, -NAVE))
        W.plate(shapely.Polygon([(0, y0), (W.L, y0), (W.L, y1), (NAVE, q), (0, y1)]), 0, None, BLANK)
    for s in (1, -1):
        _arm_end(M, S, s, fine)
    _choir_end(M, S, fine)


def _gable(M, S, W, half, foot, eave, tip, wall0, fine, n=6, posts=3) -> None:
    """The end of a high roof: courses, blind arches with a window in the middle one, and in the gable a row of small columns that grow toward its middle."""
    x = W.L / 2
    blind(M, W, x - half, x + half, 3, wall0, eave - 2.3, eave - .5, fine, .2, .5, "dwd", (3.6, 1.5), rows(wall0, eave, .45, .32, .2), hoods=.2)
    ledge(M, [W.P(x - half, 0)[::2], W.P(x + half, 0)[::2]], S.y + eave, .5, .7)
    g = shapely.Polygon([(x - half - .55, eave), (x + half + .55, eave), (x, tip + .35)])
    rise = (tip - eave) / half
    hole = shapely.Polygon([(x - half + .9, eave + .1), (x + half - .9, eave + .1), (x, tip - .55)])
    W.plate(g.difference(hole), .12, -.7, BLANK)
    W.plate(hole, -.55, None, BLANK)
    for i in range(1, n):
        u = x - half + 2 * half * i / n
        top = tip - .5 - abs(u - x) * rise
        if top - eave > .5:
            pillar(M, W.P(u, 0, -.15)[::2], S.y + eave + .05, S.y + top, .11, tuple(W.d), fine, 8 if fine else 5)
    _rake(M, W, x - half - .55, eave, x, tip + .35, fine)
    _rake(M, W, x + half + .55, eave, x, tip + .35, fine)


def _rake(M, W, x0, y0, x1, y1, fine, z0=-.7, z1=.42) -> None:
    """The ledge up a slope, leaves in a row on it."""
    s = 1 if x1 > x0 else -1
    L = math.hypot(x1 - x0, y1 - y0)
    nx, ny = -(y1 - y0) / L * s, abs(x1 - x0) / L
    for h0, h1, z in ((-.30, -.08, z1 * .6), (-.10, .14, z1)):
        a, b, c, d = ((x0 + nx * h0, y0 + ny * h0), (x1, y1 + h0 / ny), (x1, y1 + h1 / ny), (x0 + nx * h1, y0 + ny * h1))
        W.plate(shapely.Polygon([a, b, c, d]), z, z0, TRIM)
    if fine:
        for k in np.arange(.4, L - .2, .62):
            p = W.P(x0 + (x1 - x0) * k / L + nx * .12, 0, z1 - .22)[::2]
            y = W.S.y + y0 + (y1 - y0) * k / L + .10
            o.lathe(M, p, [(.17, y), (.11, y + .14), (.19, y + .32), (0, y + .52)], 6, TRIM, crease=1.2)


def _half(M, S, c, r, turn, sweep, tiers, fine, n, cone) -> None:
    """An apse: a round of columns with blind arches, and what `tiers` puts over it, under half a cone of lead."""
    W = Skin(M, S, c=c, r=r, turn=turn, step=.5 if fine else 1.0)
    L = r * sweep
    b, x0 = L / n, -L / 2
    xs = [x0 + b * (i + .5) for i in range(n)]
    spring = 9.15
    w = b - .62
    head = spring + .2 + w / 2
    top = Y1 - .6
    W.plate(shapely.box(-b / 2, spring, b / 2, top).difference(arch(0, w, spring - 1, head)), 0, -.4, BLANK, xs)
    hood(W, 0, w, head, .22, .1, 7, xs)
    own = rows(S.low, 7.0, 1.4, .2, 1.8) + rows(7.0, top, .55, .3, .3) if fine else None
    win = arch(0, w * .46, 5.2, 9.2)
    glazed = [x for i, x in enumerate(xs) if (i + n // 2) % 3 == 0 and n > 6]
    g = shapely.box(-b / 2, S.low, b / 2, top - .02)
    W.plate(g, -.4, None, BLANK, [x for x in xs if x not in glazed], own)
    if glazed:
        W.plate(g.difference(win), -.4, -.9, BLANK, glazed, own)
        W.plate(win, -.88, None, GLASS, glazed)
    for x in xs:
        if fine and x not in glazed:
            lozenge(W.at(x), 0, spring + .25, w * .38, 4 if n > 6 else 16, -.38)
    for i in range(n + 1):
        V = W.at(x0 + b * i)
        pillar(M, V.P(0, 0, .02)[::2], S.y + .75, S.y + spring, .33, tuple(V.d), fine, 14 if fine else 6, n > 6)
        V.box(-.40, .40, spring - .02, spring + .22, -.36, .36, TRIM)
    lo = turn - sweep / 2
    o.lathe(M, c, [(r + .55, S.y + S.low), (r + .55, S.y + .5), (r + .42, S.y + .58), (r + .42, S.y + .76), (r - .5, S.y + .8)], 40, TRIM, lo, sweep, .3)
    y = Y1
    rim(M, c, S.y + y, r, .66, .95, 40, lo, sweep, 1.6)
    for kind, y1, q in tiers:
        if kind == "lozenges":
            W.plate(shapely.box(x0, y, -x0, y1), 0, None, BLANK, courses=rows(y, y1, .42, .3, .2) if fine else None)
            for x in xs if fine else ():
                lozenge(W.at(x), 0, (y + y1) / 2 - .1, (y1 - y) * .36)
        else:
            inner = Skin(M, S, c=c, r=r - 1.25, turn=turn, step=.6)
            k = inner.L / W.L
            wall = shapely.box(x0 * k, y, -x0 * k, y1)
            inner.plate(wall, 0, None, BLANK, courses=rows(y, y1, .5, .32, .4) if fine else None)
            for x in xs[1::3] if fine else ():
                inner.at(x * k).plate(arch(0, .8, y + 1.0, y + 3.3), .03, None, GLASS)
            o.lathe(M, c, [(r - 1.4, S.y + y1 - .44), (r, S.y + y1 - .44)], 40, BLANK, lo, sweep)  # its ceiling
            if kind == "arches":
                gallery(M, W, x0, -x0, q, y + .02, y1 - .5, fine, .17, (y1 - y) - 2.0, -.2, .22)
            else:  # columns under a straight beam
                for i in range(q + 1):
                    V = W.at(x0 + L * i / q)
                    pillar(M, V.P(0, 0, -.2)[::2], S.y + y + .02, S.y + y1 - .62, .15, tuple(V.d), fine)
                o.lathe(M, c, [(r - .42, S.y + y1 - .42), (r - .42, S.y + y1 - .62), (r + .04, S.y + y1 - .62), (r + .04, S.y + y1 - .42)], 40, TRIM, lo, sweep, .3)
        y = y1
        rim(M, c, S.y + y, r, .5, .8, 40, lo, sweep, 1.7)
    o.lathe(M, c, [(r + .5, S.y + y + .02), (.0, S.y + y + cone)], 40, PITCHED, lo, sweep)


def _arm_end(M, S, s, fine) -> None:
    m, h = CROSS
    r = ARM[2]
    p, q = ((ARM[0], r), (ARM[1], r)) if s > 0 else ((ARM[1], -r), (ARM[0], -r))
    W = Skin(M, S, p, q)
    for f in (-1, 1):  # what closes the aisles under their sloping roofs
        x = W.L / 2 + f * (m - ARM[0]) if s * f < 0 else W.L / 2 + f * (ARM[1] - m)
        e = 0 if f < 0 else W.L
        g = shapely.Polygon([(e, Y2), (W.L / 2 + f * h, Y2), (W.L / 2 + f * h, 21.4)])
        W.plate(g, 0, -.5, BLANK)
        _rake(M, W, e, Y2 + .1, W.L / 2 + f * h, 21.5, fine)
    _gable(M, S, W, h, Y2, 26.4, 29.3, Y2, fine)
    top = W.P(W.L / 2, 0, -.2)[::2]
    o.cross(M, top, S.y + 29.8, 2.2, W.d, ball=True, kind=IRON)
    W.plate(shapely.box(5.8, S.low, W.L - 5.8, Y1 - .6), -.42, None, BLANK, courses=rows(S.low, Y1 - .6, 1.4, .2, 1.8) if fine else None)
    c = S.w(m, s * 30.4)
    turn = math.atan2(*(np.array(S.w(m, s * 40)) - c)[::-1])
    a = 2 * math.acos((r - 30.4) / 6.4)
    _half(M, S, c, 6.4, turn, a, [("lozenges", 15.0, 0), ("arches", 20.2, 7)], fine, 5, 1.9)


def _choir_end(M, S, fine) -> None:
    W = Skin(M, S, (LONG, WIDE), (LONG, -WIDE))
    for f in (-1, 1):
        e, x = (0 if f < 0 else W.L), WIDE + f * NAVE
        W.plate(shapely.Polygon([(e, Y2), (x, Y2), (x, 23.2)]), 0, -.5, BLANK, courses=rows(Y2, 23.3, .42, .34, .2) if fine else None)
        _rake(M, W, e, Y2 + .1, x, 23.3, fine)
    _gable(M, S, W, NAVE, Y2, 28.2, 31.4, Y2, fine)
    o.cross(M, W.P(WIDE, 0, -.2)[::2], S.y + 31.9, 2.0, W.d, ball=True, kind=IRON)
    u, r = APSE
    c = S.w(u, 0)
    for s in (1, -1):  # it starts with a short straight stretch
        V = Skin(M, S, *(((LONG, r), (u, r)) if s > 0 else ((u, -r), (LONG, -r))))
        V.plate(shapely.box(-.6 if s > 0 else 0, S.low, V.L + (0 if s > 0 else .6), 23.0), 0, -.8, BLANK, courses=rows(S.low, 23, .6, .3, 1.8) if fine else None)
        for y, h in ((Y1, .66), (18.6, .5), (22.9, .5)):
            ledge(M, [V.P(0, 0)[::2], V.P(V.L, 0)[::2]], S.y + y, h, 1.0)
    _slope(M, S, [((LONG, r + .4), 22.9), ((u, r + .4), 22.9), ((u, 0), 25.6), ((LONG, 0), 25.6)])
    _slope(M, S, [((LONG, -r - .4), 22.9), ((u, -r - .4), 22.9), ((u, 0), 25.6), ((LONG, 0), 25.6)])
    _half(M, S, c, r, math.atan2(S.e[1], S.e[0]), math.pi, [("arches", 18.6, 17), ("beam", 22.9, 17)], fine, 9, 2.7)


def _front(M, S, fine) -> None:
    """Seven arches with three doors of bronze under them, and over those four open galleries, each as broad as the roofs behind it let it be."""
    W, y = Skin(M, S, (0, -WIDE), (0, WIDE)), S.y
    foot, top, back = .45, Y1 - .6, -.62
    ends, at = 16.15, [-16.15, -12.0, -7.0, -2.8, 2.8, 7.0, 12.0, 16.15]
    m = WIDE
    spring = 9.4
    holes = []
    for a, b in zip(at, at[1:]):
        w = b - a - .72
        holes.append(arch(m + (a + b) / 2, w, spring - 1, spring + (.1 if w > 4.5 else .28 if w > 4 else .45) + w / 2, 10 if fine else 5))
    W.plate(shapely.box(m - ends, spring, m + ends, top).difference(shapely.union_all(holes)), 0, back, BLANK)
    tall = [(0.0, 3.5, 7.0), (-9.5, 2.5, 5.6), (9.5, 2.5, 5.6)]
    wall = shapely.box(m - ends, S.low, m + ends, top - .02).difference(shapely.union_all([shapely.box(m + x - w / 2, foot - .1, m + x + w / 2, foot + h) for x, w, h in tall]))
    W.plate(wall, back, back - .8, BLANK, courses=rows(S.low, top, 1.25, .26, 2.0) if fine else None)
    for s in (-1, 1):
        a, b = sorted((m + s * ends, m + s * (WIDE - .02)))
        W.plate(shapely.box(a, S.low, b, top), 0, back, BLANK, courses=rows(S.low, top, .85, .3, 1.8) if fine else None)
    for g, a, b in zip(holes, at, at[1:]):
        x0, _, x1, y1 = g.bounds
        hood(W, (x0 + x1) / 2, x1 - x0, y1, .30, .14, 9)
        x, w = (x0 + x1) / 2, x1 - x0
        if abs(x - m) in (9.5,) or abs(x - m) < .1:
            continue
        if fine:
            lozenge(W, x, spring + .2, 1.25, 4, back)
    for i, (x, w, h) in enumerate(tall):
        door(W, m + x, foot, w, h, fine, .5, back + .06, .6, 5 if not i else 4)
        r = w + .9
        y0 = foot + h + .72
        ring = lambda k: arch(m + x, r + k, y0, y0 + (r + k) / 2, 9)
        W.plate(ring(.75).difference(ring(0)), back + .30, back, TRIM)
        egg = lambda q, a, u, v: shapely.affinity.scale(shapely.Point(m + x + q * r, y0 + a * r).buffer(1, 6), u * r, v * r).intersection(ring(-.35))
        for g, c, z in ((ring(0), "#808a86", .06), (ring(-.35), "#a0957c", .08), (egg(0, .2, .13, .24), "#6f7884", .10), (egg(-.24, .1, .11, .16), "#8a766a", .10), (egg(.24, .1, .11, .16), "#79857a", .10)):
            with wearing(M, BLANK=(K.STONE, c, WHOLE)):  # what is laid there in small glass
                W.plate(g, back + z)
        if i and fine:
            lozenge(W, m + x, spring + 1.35, .62, 16, back)
    for k, x in enumerate(at):
        far = abs(x) > 16
        c = W.P(m + x, 0, .02 if not far else -.1)[::2]
        pillar(M, c, y + foot + .55, y + spring, .45 if not far else .34, (W.d[0], W.d[1]), fine, 16 if fine else 6, True)
        W.box(m + x - .5, m + x + .5, spring - .02, spring + .25, back + .02, .5, TRIM)
        W.box(m + x - .66, m + x + .66, S.low, foot + .56, back, .62, TRIM, top=.06)
    if fine:
        teeth(W, top + .08, .22, .5, .26)
        for i, c in enumerate(("#a9aeac", "#c2b190", "#a87a68", "#a3a9a8")):  # slabs of colored stone let in beside the great door
            with wearing(M, BLANK=(K.STONE, c, WHOLE)):
                x, q = m - 5.75 + 1.0 * (i % 2), 3.2 + 1.9 * (1 - i // 2)
                W.plate(shapely.box(x, q, x + .85, q + .85), back + .03)
    deep = -1.5
    inner = lambda x0, x1, a, b, **k: W.plate(shapely.box(m + x0, a, m + x1, b), deep, None, BLANK, courses=rows(a, b, .8, .26, .6) if fine else None, **k)
    slots = lambda xs, a, h: [W.plate(arch(m + x, .62, a + .9, a + h), deep + .03, None, GLASS) for x in xs]
    path = lambda x0, x1: [W.P(m + x0, 0)[::2], W.P(m + x1, 0)[::2]]
    deck = lambda x0, x1, h: quad(M, [W.P(m + q, h, z) for q, z in ((x0, .1), (x1, .1), (x1, deep - .1), (x0, deep - .1))], (0, 1, 0), LEVEL)
    lid = lambda x0, x1, h: quad(M, [W.P(m + q, h, z) for q, z in ((x0, .1), (x1, .1), (x1, deep - .1), (x0, deep - .1))], (0, -1, 0), BLANK)
    # the first gallery, all across
    deck(-WIDE, WIDE, Y1)
    inner(-ends, ends, Y1, Y2)
    slots((-15.1, -9.3, 0, 9.3, 15.1), Y1, 3.1)
    gallery(M, W, m - ends + .1, m + ends - .1, 19, Y1 + .02, Y2 - .55, fine, .2, 3.75, -.18, .24)
    lid(-WIDE, WIDE, Y2 - .56)
    for s in (-1, 1):
        a, b = sorted((m + s * ends, m + s * (WIDE - .02)))
        W.plate(shapely.box(a, Y1, b, Y2 - .5), .1, deep, BLANK, courses=rows(Y1, Y2, .42, .34, .3) if fine else None)
    ledge(M, path(-WIDE, WIDE), y + Y1, .66, 1.1)
    ledge(M, path(-WIDE, WIDE), y + Y2, .62, 1.1)
    if fine:
        teeth(W, Y2 - .5, .2, .45, .24, z=.06)
    # the second: arches in the middle, and columns ever shorter under the slopes of the aisles' roofs
    deck(-WIDE, WIDE, Y2)
    e, t = Y2 + .75, 23.75
    line = lambda x: t - (t - e) * (abs(x) - NAVE) / (WIDE - NAVE)
    W.plate(shapely.Polygon([(m - WIDE + .4, Y2), (m + WIDE - .4, Y2), (m + WIDE - .4, line(WIDE) - .1), (m + NAVE, t), (m + NAVE, Y3), (m - NAVE, Y3), (m - NAVE, t), (m - WIDE + .4, line(WIDE) - .1)]), deep, None, BLANK,
            courses=rows(Y2, Y3, .8, .26, .6) if fine else None)
    slots((-4.0, .8, 4.0), Y2, 3.2)
    gallery(M, W, m - NAVE + .2, m + NAVE - .2, 8, Y2 + .02, Y3 - .55, fine, .2, 3.85, -.18, .24)
    lid(-NAVE, NAVE, Y3 - .56)
    for s in (-1, 1):
        q = lambda x, h: (m + s * x, h)
        W.plate(shapely.Polygon([q(NAVE - .2, line(NAVE) - .62), q(WIDE, line(WIDE) - .62), q(WIDE, line(WIDE)), q(NAVE - .2, line(NAVE))]), .06, deep, BLANK, inner=True)
        W.plate(shapely.Polygon([q(WIDE, Y2), q(WIDE, line(WIDE) - .3), q(WIDE - 1.6, line(WIDE - 1.6) - .3), q(WIDE - 1.6, Y2)]), .06, deep, BLANK)
        for i in range(1, 6):
            x = NAVE - .2 + 1.58 * i
            pillar(M, W.P(m + s * x, 0, -.18)[::2], y + Y2 + .02, y + line(x) - .60, .19, tuple(W.d), fine)
        _rake(M, W, m + s * (WIDE + .5), line(WIDE) - .1, m + s * (NAVE - .1), t + .15, fine, deep, .55)
        saint(M, W.P(m + s * (WIDE - .1), 0, -.2)[::2], y + line(WIDE) + .5, 1.9, W.n, 2 + s, "f")
        W.box(m + s * (WIDE - .1) - .4, m + s * (WIDE - .1) + .4, line(WIDE) - .2, line(WIDE) + .5, -.6, .3, TRIM)
    # the third, as broad as the nave
    ledge(M, path(-NAVE - .1, NAVE + .1), y + Y3, .62, 1.1)
    deck(-NAVE, NAVE, Y3)
    inner(-NAVE + .1, NAVE - .1, Y3, Y4)
    slots((-3.2, 0, 3.2), Y3, 3.0)
    gallery(M, W, m - NAVE + .25, m + NAVE - .25, 8, Y3 + .02, Y4 - .55, fine, .19, 3.45, -.18, .24)
    lid(-NAVE, NAVE, Y4 - .56)
    for s in (-1, 1):  # it is open to the sides as well
        V = Skin(M, S, *(((-.1, NAVE), (1.5, NAVE)) if s > 0 else ((1.5, -NAVE), (-.1, -NAVE))))
        V.plate(shapely.box(0, Y4 - 1.2, 1.6, Y4 - .5), .05, -.4, BLANK)
        V.plate(shapely.box(0, Y4, 1.6, Y4 + 1.4), .05, -.3, BLANK, courses=rows(Y4, Y4 + 1.4, .5, .3, .3) if fine else None)
    ledge(M, path(-NAVE - .1, NAVE + .1), y + Y4, .62, 1.1)
    if fine:
        teeth(W, Y3 - .5, .2, .45, .24, m - NAVE, m + NAVE, .06)
        teeth(W, Y4 - .5, .2, .45, .24, m - NAVE, m + NAVE, .06)
    # the fourth, in the gable: its arches climb with it
    deck(-NAVE, NAVE, Y4)
    e, half = Y4 + 1.35, NAVE + .15
    line = lambda x: PEAK - (PEAK - e) * abs(x) / half
    g = shapely.Polygon([(m - half, Y4), (m + half, Y4), (m + half, e), (m, PEAK), (m - half, e)])
    b, n = (2 * NAVE - .7) / 8, 8
    cut = []
    for i in range(n):
        x = (i - 3.5) * b
        h = line(abs(x) + b * .5) - .52
        cut.append(arch(m + x, b - .42, Y4 - 1, h, 6))
        hood(W, m + x, b - .42, h, .14, .07, 5, z=.06)
    W.plate(g.difference(shapely.union_all(cut)), .06, -.42, BLANK, inner=True)
    W.plate(g.buffer(-.05), deep, None, BLANK, courses=rows(Y4, PEAK, .5, .3, .3) if fine else None)
    for i in range(1, n):
        x = (i - 4) * b
        c, h = W.P(m + x, 0, -.18)[::2], min(line(abs(x) + b) - .52, line(abs(x)) - .9) - b * .3
        W.box(m + x - .2, m + x + .2, h, h + .2, -.42, .12, TRIM)
        M.box(c, tuple(W.d), (.26, .28), y + Y4, y + Y4 + .1, TRIM)
        pillar(M, W.P(m + x, 0, .10)[::2], y + Y4 + .02, y + max(h, Y4 + .9), .15, tuple(W.d), fine)
    for s in (-1, 1):
        _rake(M, W, m + s * (half + .4), e - .15, m, PEAK + .12, fine, deep - .1, .55)
        q = W.P(m + s * (NAVE - .1), 0, -.3)[::2]
        M.box(q, tuple(W.d), (.42, .42), y + e - .3, y + e + .7, TRIM)
        saint(M, q, y + e + .7, 1.9, W.n, 4 + s, "f")
    M.box(W.P(m, 0, -.3)[::2], tuple(W.d), (.45, .45), y + PEAK - .2, y + PEAK + .75, TRIM)
    saint(M, W.P(m, 0, -.3)[::2], y + PEAK + .75, 2.3, W.n, 0, "f")


def _cupola(M, S, fine) -> None:
    """Over the crossing a dome longer than it is broad: a drum with blind arches, a gothic gallery like a crown round its foot, and a shell of lead with a ball on it."""
    n0, y, m = len(M.P), S.y, S.w(64.8, 0)
    c, r = (0.0, 0.0), 8.0
    W = Skin(M, S, c=c, r=r, turn=0.0, step=.6)
    b = W.L / 16
    xs = [b * i for i in range(16)]
    o.lathe(M, c, [(r, y + 25), (r, y + 30.3)], 40, BLANK)
    W.plate(shapely.box(-b / 2, 30.2, b / 2, 34.3).difference(arch(0, b - .5, 29, 33.7)), 0, -.3, BLANK, xs)
    hood(W, 0, b - .5, 33.7, .2, .08, 6, xs)
    W.plate(shapely.box(-b / 2, 30.2, b / 2, 34.3), -.3, None, BLANK, xs, rows(30.2, 34.3, .4, .3, .2) if fine else None)
    for x in xs[::2]:
        W.at(x).plate(arch(0, 1.0, 31.0, 33.0), -.26, None, GLASS)
    rim(M, c, y + 34.8, r, .55, .9, 48, back=1.5)
    n = 36
    G = Skin(M, S, c=c, r=r + .3, turn=0.0, step=.4)
    b = G.L / n
    o.lathe(M, c, [(r - .75, y + 34.7), (r - .75, y + 37.4)], 40, BLANK)
    for i in range(n):
        V = G.at(b * i)
        q = V.P(0, 0, -.15)[::2]
        pillar(M, q, y + 34.8, y + 36.5, .09, tuple(V.d), fine, 6 if fine else 4)
        T = G.at(b * (i + .5))
        g = shapely.Polygon([(-b / 2, 36.5), (b / 2, 36.5), (b / 2, 37.0), (0, 38.2), (-b / 2, 37.0)])
        T.plate(g.difference(arch(0, b - .3, 36, 37.1, 4)), -.03, -.27, TRIM, inner=True)
        o.lathe(M, q, [(.15, y + 36.5), (.13, y + 37.7), (.2, y + 37.8), (0, y + 38.9)], 4, TRIM, crease=.3)
    o.lathe(M, c, [(r + .1, y + 37.0), (r - 1.2, y + 37.5)], 40, SHEET)
    shell = [(7.35 * math.cos(t) ** .92, y + 37.1 + 8.7 * math.sin(t)) for t in np.linspace(0, 1.50, 12 if fine else 7)]
    o.lathe(M, c, shell + [(0, y + 45.9)], 48 if fine else 24, SHEET)
    if fine:
        o.ribs(M, c, shell, 48, .14, SHEET, proud=.13)
    moved(M, n0, np.diag([1.06, 1, .80]))
    # what stands on top is round again
    o.lathe(M, c, [(1.0, y + 45.5), (.9, y + 45.9), (.45, y + 46.2), (.4, y + 46.7), (.7, y + 46.9)], 16, TRIM, crease=.5)
    o.lathe(M, c, [(1.0 * math.sin(t) + .02, y + 47.8 - 1.0 * math.cos(t)) for t in np.linspace(.3, math.pi, 10)], 18, SHEET)
    o.cross(M, c, y + 48.7, 2.6, (0.0, 1.0), ball=False, kind=IRON)
    e, s = S.e, np.array([-S.e[1], S.e[0]])
    moved(M, n0, [[e[0], 0, s[0]], [0, 1, 0], [e[1], 0, s[1]]], (m[0], 0, m[1]))


def _duomo(M, S, fine) -> None:
    for out, h in ((2.4, .15), (1.7, .30), (1.0, .45)):  # the pavement round it, three steps up
        g = _plan().buffer(out, join_style="mitre")
        q = [S.w(*p) for p in shapely.geometry.polygon.orient(g, -1.0).exterior.coords]
        for a, b in zip(q, q[1:]):
            M.upright(a, b, S.y + (S.low if out > 2 else h - .16), S.y + h, S.y + h, LEVEL)
        for t in triangles(g.difference(_plan().buffer(-.8 if out < 1.5 else out - .8, join_style="mitre"))):
            quad(M, [(*S.w(*p)[:1], S.y + h, S.w(*p)[1]) for p in t], (0, 1, 0), LEVEL)
    _walls(M, S, fine)
    _leads(M, S, fine)
    _front(M, S, fine)
    _cupola(M, S, fine)


def raise_(M, S, fine: bool) -> None:
    if not fine and S.style["name"] != TOWER:  # from afar the gray courses run together with the white ones
        M.wear[BLANK] = (K.STONE, "#cbc8bd", .42)
    {TOWER: _tower, DUOMO: _duomo, ROUND: _baptistery}[S.style["name"]](M, S, fine)

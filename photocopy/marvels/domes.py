"""Three holy places known by their domes: Saint Basil's on Red Square, nine churches of brick under a tent and eight bulbs of which no two are alike; Hagia Sophia, its shallow
dome of lead over forty windows, held by half domes and by towers that are buttresses, with four minarets of three kinds; and the Golden Temple of Amritsar in its pool."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..buildings import ACCENT
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, quad, wearing
from ..gothic import Wall as Plain

ROWS = [
    dict(name="Saint Basil's Cathedral", at=(55.7525, 37.6231), front=(55.752394971, 37.622761045), way=62.0),
    dict(name="Hagia Sophia", at=(41.0086, 28.9802), front=(41.008798581, 28.979487663), way=122.7, yard=(62, 6.0, "#c4baa8", "stone", (41.0074, 28.9807))),
    dict(name="Golden Temple", at=(31.6200, 74.8765), front=(31.620027, 74.876437), way=123.2, gone=[(31.62018, 74.876175)], yard=(150, 9.0, "#ebe6dc", "marble")),
]

BASE = [(4.5, -16.3), (15.4, -16.3), (17.6, -15.5), (20.4, -18.1), (24.1, -18), (26.3, -15.7), (39, -15.7), (39, -10.8), (39.6, -4), (41.0, -1.7), (41.0, 2.0), (39.4, 3.8), (35, 5), (35, 16.8), (26.2, 16.2), (23.3, 19), (19.3, 19),
        (16.5, 16.2), (4.5, 16.4), (4.6, 5.4), (1.4, 2.2), (1.4, -2.3), (4.6, -5.4)]  # Saint Basil's galleries
PORCH = 23.2  # how far to each side of the axis its two porches stand
TOWER = [(38.7, 18.8), (47.2, 20.8), (49.2, 12.6), (40.8, 10.6)]
MOSCOW = [(3.6, -26.7), (10.6, -26.7), (10.6, -16.3), (15.4, -16.3), (17.6, -15.5), (20.4, -18.1), (24.1, -18), (26.3, -15.7), (31.2, -15.7), (31.3, -20.8), (39.1, -20.7), (39, -16.2), (43.4, -16.2), (44.7, -14.4), (43.9, -11.1), (45.7, -8.5), (44.0, -3.7),
          (41, -3.6), (40.8, 2.4), (42.4, 5.8), (41.2, 9), *TOWER[:1:-1], *TOWER[1::-1], (35, 17.5), (26.2, 16.2), (23.3, 19), (19.3, 18.9), (16.5, 16), (10.3, 16.3), (10.3, 24.9), (4.1, 24.9), (4.6, 5.4), (1.3, 2.1), (1.4, -2.3), (4.6, -5.4)]

SOPHIA = [(88.6, -41.7), (88.7, -37.7), (76.7, -37.7), (77.3, -54.7), (58.2, -57.3), (57.6, -47.1), (52.7, -47.4), (52.3, -37.9), (48.6, -37.8), (49.5, -49.4), (34.7, -50.3), (34.5, -37.8), (28.2, -38), (28.3, -54.3), (6.4, -54.7), (6, -43.4), (-.9, -43.4),
          (-.9, -36), (-8.2, -36), (-8.2, -41.5), (-14.2, -41.6), (-14.3, -26.3), (-1, -26.2), (-1.2, 21.2), (-15.5, 20.7), (-15.6, 30), (-13.1, 30.2), (-13.3, 43), (-2.8, 43.2), (-3, 54.3), (8.1, 54.6), (8.1, 52.2), (14.8, 52.4), (14, 73.6), (20.5, 74.1),
          (21, 62), (37.9, 62.2), (38.2, 54.6), (47, 54.8), (47.1, 36.4), (49.6, 36.3), (49.6, 48.3), (57.9, 48.2), (57.8, 36.6), (65, 37.4), (65.1, 47.8), (74.9, 47.6), (75, 37.4), (82, 37.5), (82, 47.5), (86.4, 47.7), (85.6, 61.1), (101.1, 61.7),
          (102.4, 39.3), (106.1, 39.3), (108.4, -14.9), (118.4, -14.3), (120, -35.7), (112.2, -35.8), (112.9, -43.1), (105.4, -43), (105.4, -41.6)]
HOUSE = [(1.7, -6.95), (1.7, 6.95), (17.7, 6.95), (22.3, 2.1), (22.3, -2.1), (17.7, -6.95)]  # Amritsar: the temple itself
QUAY = [(-2.2, -10.6), (-2.2, 10.6), (19.4, 10.6), (26.2, 3.6), (26.2, -3.6), (19.4, -10.6)]  # and the platform it stands on

RED, WHITE, GREEN = "#ad4a30", "#e9e1d2", "#2f8461"
PINK, STONE, LEAD, RUST = "#c39583", "#b9ac98", "#8f979b", "#aa5b48"
GOLD, OLD = "#d6a437", "#a87a2a"


def ground(name: str) -> list:
    return MOSCOW if name.startswith("Saint") else SOPHIA if name.startswith("Hagia") else QUAY


def wear(name: str) -> dict:
    w = {GLASS: (K.PANE, "#262c31", 0), TIMBER: (K.WOOD, "#4a3223", .3), IRON: (K.METAL, "#33302c", 0), GILT: (K.GOLD, GOLD, 0)}
    if name.startswith("Saint"):
        return w | {BLANK: (K.BRICK, RED, 0), TRIM: (K.PLASTER, WHITE, 0), PITCHED: (K.SLATE, "#2f6a4d", 0), LEVEL: (K.PLASTER, GREEN, 0), SHEET: (K.PLASTER, GREEN, 0)}
    if name.startswith("Hagia"):
        return w | {BLANK: (K.PLASTER, PINK, 0), TRIM: (K.STONE, "#c9bda9", .7), PITCHED: (K.METAL, LEAD, 0), LEVEL: (K.METAL, "#868e92", 0), SHEET: (K.PLASTER, RUST, 0), ACCENT: (K.ROCK, STONE, .5)}
    return w | {BLANK: (K.MARBLE, "#e4e0d6", 1.2), TRIM: (K.MARBLE, "#ebe7dd", 1.2), PITCHED: (K.GOLD, GOLD, 0), LEVEL: (K.MARBLE, "#dcd8cd", 1), SHEET: (K.GOLD, OLD, 0)}


# ------------------------------------------------------------------------------------------------ tools of all three

def paint(M, colour: str, stuff=K.PLASTER) -> None:
    """What ACCENT is from here on."""
    M.wear = M.wear | {ACCENT: (stuff, colour, 0)}


class Wall(Plain):
    """One whose blocks and ledges are never longer than what soot.py reads quickly."""

    def box(self, x0, x1, *a, **k):
        q = np.linspace(x0, x1, max(1, math.ceil(abs(x1 - x0) / 14)) + 1).tolist()
        for a_, b_ in zip(q, q[1:]):
            super().box(a_, b_, *a, **k)

    def flat(self, g, z, kind):
        if not g.is_empty:
            super().flat(g, z, kind)


def _loop(g) -> list:
    """Its corners, so that whoever follows them has the building behind each wall, left to right."""
    g = g if hasattr(g, "exterior") else shapely.Polygon(g)
    return [(float(a), float(b)) for a, b in shapely.geometry.polygon.orient(g, -1.0).exterior.coords[:-1]]


def _walls(M, S, g, least=.3):
    p = _loop(g)
    for a, b in zip(p, p[1:] + p[:1]):
        W = Wall(M, S, a, b)
        if W.L > least:
            W.p, W.q = a, b
            yield W


def _gon(u, v, a, n=8, turn=None) -> list:
    """A plan of n equal sides, each `a` from its middle. One side looks to the front unless it is turned."""
    r, t = a / math.cos(math.pi / n), math.pi / n if turn is None else turn
    return [(u + r * math.cos(t - k * math.tau / n), v + r * math.sin(t - k * math.tau / n)) for k in range(n)]


def _side(M, S, u, v, a, t, w) -> Wall:
    """A piece of wall w long that looks the way t from (u, v), a away from it."""
    c, s = math.cos(t), math.sin(t)
    return Wall(M, S, (u + a * c - s * w / 2, v + a * s + c * w / 2), (u + a * c + s * w / 2, v + a * s - c * w / 2))


def _solid(M, S, pts, y0, y1, kind=BLANK, top=None) -> None:
    o.slab(M, [S.w(*p) for p in _loop(pts)], S.y + y0, S.y + y1, kind, top)


def _band(M, S, pts, prof, kind=TRIM) -> None:
    """A moulding right round a plan: (metres out, height) from below."""
    p = _loop(pts)
    path = []
    for a, b in zip(p, p[1:] + p[:1]):
        k = max(1, math.ceil(math.dist(a, b) / 14))
        path += [S.w(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k) for i in range(k)]
    o.moulding(M, path, [(r, S.y + y) for r, y in prof], True, kind)


def _turn(M, S, u, v, prof, n=16, kind=TRIM, **k) -> None:
    o.lathe(M, S.w(u, v), [(r, S.y + y) for r, y in prof], n, kind, **k)


def _spire(M, S, pts, y, tip, u, v, kind=PITCHED, over=0.0) -> None:
    o.tent(M, [S.w(*p) for p in _loop(pts)], S.y + y, (S.w(u, v)[0], S.y + tip, S.w(u, v)[1]), kind, over)


def _frustum(M, S, A, ya, B, yb, kind) -> None:
    """A sloping skirt between two plans of as many corners."""
    n = len(A)
    c = np.mean([S.w(*p) for p in A], 0)
    for i in range(n):
        j = (i + 1) % n
        q = [(*(w := S.w(*p))[:1], S.y + y, w[1]) for p, y in ((A[i], ya), (A[j], ya), (B[j], yb), (B[i], yb))]
        m = np.mean([(a, b) for a, _, b in q], 0) - c
        quad(M, q, (*m[:1], .3, m[1]) if abs(yb - ya) > .02 else (0, 1, 0), kind)


def _half(x, y, r, n=10):
    return shapely.Polygon([(x + r * math.cos(a), y + r * math.sin(a)) for a in np.linspace(0, math.pi, n + 1)])


def _ring(x, y, r0, r1, n=10):
    a = np.linspace(0, math.pi, n + 1)
    return shapely.Polygon([(x + r1 * math.cos(t), y + r1 * math.sin(t)) for t in a] + [(x + r0 * math.cos(t), y + r0 * math.sin(t)) for t in a[::-1]])


def _arched(x, w, y0, y1, n=8):
    """An opening with a round head."""
    return shapely.union_all([shapely.box(x - w / 2, y0, x + w / 2, y1 - w / 2 + .01), _half(x, y1 - w / 2, w / 2, n)])


def _open(W, face, holes, deep=.5, kind=BLANK, back=GLASS, bars=0.0, z=0.0, bar=TRIM) -> None:
    """A wall with openings cut into it, and what one sees at their back. `bars`: how far apart the lattice in them is, for one near enough to see it."""
    g = shapely.union_all(holes)
    W.plate(face.difference(g), z, z - deep, kind)
    W.flat(g.intersection(face), z - deep + .01, back)
    if bars:
        for h in holes:
            x0, y0, x1, y1 = h.bounds
            n, m = max(1, round((x1 - x0) / bars)), max(1, round((y1 - y0) / bars))
            for i in range(1, n):
                x = x0 + (x1 - x0) * i / n
                top = shapely.LineString([(x, y0), (x, y1)]).intersection(h).bounds[3]
                W.box(x - .03, x + .03, y0, top, z - deep + .02, z - deep + .09, bar)
            for j in range(1, m):
                y = y0 + (y1 - y0) * j / m
                a, _, b, _ = shapely.LineString([(x0 - 1, y), (x1 + 1, y)]).intersection(h).bounds
                W.box(a, b, y - .03, y + .03, z - deep + .02, z - deep + .08, bar)


def _back(W, g, z, kind=BLANK) -> None:
    """The inner side of a wall that one can look through."""
    for q in shapely.get_parts(g):
        for t in shapely.get_parts(shapely.constrained_delaunay_triangles(q)) if q.geom_type == "Polygon" else ():
            quad(W.M, [W.P(x, y, z) for x, y in t.exterior.coords[:3]], tuple(-np.array(W.face)), kind)


class Bulb:
    """A dome told by its outline, (radius, height) from the neck up: a place on it is how far round and how far up one is, and how far out."""

    def __init__(self, M, S, u, v, prof):
        q = np.array(prof, float)
        d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
        s = np.linspace(0, d[-1], 160)
        R, Y = (np.interp(s, d, q[:, k]) for k in (0, 1))
        for _ in range(6):  # (the map's steps are smoothed away)
            R[1:-1], Y[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4, (Y[:-2] + 2 * Y[1:-1] + Y[2:]) / 4
        self.t = np.concatenate([[0], np.cumsum(np.diff(s) / (R[1:] + .22 * R.max()))])  # rows are lower where it is slimmer, so that scales stay as broad as high
        self.t /= self.t[-1]
        self.R, self.Y, self.M, self.c = R, Y + S.y, M, S.w(u, v)
        a, b = np.gradient(Y), -np.gradient(R)
        self.A, self.B = a / np.hypot(a, b), b / np.hypot(a, b)

    def P(self, a, t, out=0.0):
        a, t, out = np.broadcast_arrays(np.asarray(a, float), np.asarray(t, float), np.asarray(out, float))
        R, Y, A, B = (np.interp(t, self.t, q) for q in (self.R, self.Y, self.A, self.B))
        k = np.interp(t, self.t, self.R) / self.R.max()  # (what stands out on it shrinks with it)
        r = R + A * out * k
        return np.stack([self.c[0] + r * np.cos(a), Y + B * out * k, self.c[1] + r * np.sin(a)], -1)

    def sheet(self, P, kind=ACCENT) -> None:
        n = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))
        n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
        away = P[:, :, [0, 2]] - np.array(self.c)
        if (n[:, :, 0] * away[:, :, 0] + n[:, :, 2] * away[:, :, 1]).sum() < 0:
            n = -n
        f = np.cross(P[1, 0] - P[0, 0], P[1, 1] - P[0, 0]) @ n[0, 0] + np.cross(P[2, 1] - P[1, 1], P[2, 2] - P[1, 1]) @ n[1, 1] if len(P) > 2 and P.shape[1] > 2 else np.cross(P[1, 0] - P[0, 0], P[1, 1] - P[0, 0]) @ n[0, 0]
        o.sheet(self.M, *((P, n) if f > 0 else (P[:, ::-1], n[:, ::-1])), kind)

    def gores(self, n, hues, turn, bulge, m=24, wide=None, k=7) -> None:
        """Swollen stripes from neck to tip, that wind round it as they climb."""
        t = np.linspace(0, 1, m + 1)[:, None]
        wide = wide or [1] * len(hues)
        edge = np.concatenate([[0], np.cumsum([wide[i % len(hues)] for i in range(n)])])
        edge = edge / edge[-1] * math.tau
        for i in range(n):
            x = np.linspace(0, 1, k)[None]
            paint(self.M, hues[i % len(hues)])
            h = bulge[i % len(bulge)]
            self.sheet(self.P(edge[i] + (edge[i + 1] - edge[i]) * x + turn * t, t, h * np.sin(math.pi * x) ** .7))

    def scales(self, n, rows, hue, out, lean=0.0, flat=False, frame=None) -> None:
        """Lozenges all over it, each a low pyramid, or a shingle whose lower tip stands off. `frame`: the colour of a net of ribs between them."""
        M, D = self.M, math.tau / n
        for j in range(rows):
            t0, t1, t2 = max((j - 1) / rows, 0), j / rows, min((j + 1) / rows, 1)
            for i in range(n):
                a = (i + (j % 2) / 2) * D + lean * t1
                k = .74 if frame else 1.0
                q = [(a, t1 + (t0 - t1) * k), (a - D / 2 * k, t1), (a, t1 + (t2 - t1) * k), (a + D / 2 * k, t1)]
                c = self.P(a, max(t1 - .2 / rows, 0), -2.0)
                paint(M, hue(i, j))
                if flat:
                    p = [self.P(*q[0], out), self.P(*q[1], out * .45), self.P(*q[2], 0), self.P(*q[3], out * .45)]
                    o.pane(M, [p[0], p[1], p[2]], ACCENT, c)
                    o.pane(M, [p[0], p[2], p[3]], ACCENT, c)
                    low = [self.P(*q[0], -.05), self.P(*q[1], -.05), self.P(*q[3], -.05)]
                    o.pane(M, [p[0], p[1], low[1], low[0]], ACCENT, self.P(a, t1, 0))
                    o.pane(M, [p[0], p[3], low[2], low[0]], ACCENT, self.P(a, t1, 0))
                    continue
                p, tip = [self.P(*w) for w in q], self.P(a, t1, out)
                for x, y in zip(p, p[1:] + p[:1]):
                    o.pane(M, [x, y, tip], ACCENT, c)
                if frame:
                    e = [self.P(*w, 0) for w in ((a, t0), (a - D / 2, t1), (a, t2), (a + D / 2, t1))]
                    r = [self.P(*w, .10) for w in ((a, t0), (a - D / 2, t1), (a, t2), (a + D / 2, t1))]
                    s = [self.P(w[0], w[1], .10) for w in q]
                    paint(M, frame)
                    for x in range(4):
                        y = (x + 1) % 4
                        o.pane(M, [r[x], r[y], s[y], s[x]], ACCENT, c)
                        o.pane(M, [s[x], s[y], p[y], p[x]], ACCENT, e[x] * 1.0 + (r[x] - s[x]) * 40)

    def waves(self, n, rows, hues, high, out) -> None:
        """Rows of zigzag, each standing out over the one below it."""
        a = np.arange(2 * n + 1) * math.pi / n
        z = np.where(np.arange(2 * n + 1) % 2, high, 0.0) / rows
        for j in range(-1, rows):
            t0, t1 = np.clip(j / rows + z, 0, 1), np.clip((j + 1) / rows + z, 0, 1)
            paint(self.M, hues[j % len(hues)])
            lo, hi, under = self.P(a, t0, out), self.P(a, t1, 0), self.P(a, t0, -.02)
            for i in range(2 * n):
                c = self.P(a[i], .5, -3)
                if t1[i] - t0[i] + t1[i + 1] - t0[i + 1] < 1e-6:
                    continue
                o.pane(self.M, [lo[i], lo[i + 1], hi[i + 1], hi[i]], ACCENT, c)
                o.pane(self.M, [lo[i], lo[i + 1], under[i + 1], under[i]], ACCENT, (lo[i] + lo[i + 1]) / 2 + np.array([0, 1.0, 0]))


def _lace(M, S, pts, y, h=.42, proud=.12, step=.34, fine=True) -> None:
    """A hem of gilded tin under an eave: a strip, and teeth that hang from it."""
    _band(M, S, pts, [(0, y - h * .45), (proud, y - h * .45), (proud, y), (0, y + .02)], GILT)
    if fine:
        for W in _walls(M, S, pts):
            n = max(1, round(W.L / step))
            for i in range(n):
                x0, x1 = W.L * i / n, W.L * (i + 1) / n
                quad(M, [W.P(x0, y - h * .44, proud - .02), W.P(x1, y - h * .44, proud - .02), W.P((x0 + x1) / 2, y - h, proud - .02)], W.face, GILT)


def _dirs(S):
    """The way that a cross spreads its arms: from north to south."""
    return float(-S.e[1]), float(S.e[0])


# ------------------------------------------------------------------------------------------------ Saint Basil's

BIG = [(3.0, 27.1), (3.65, 27.5), (4.1, 28.1), (4.42, 28.9), (4.58, 29.7), (4.5, 30.5), (4.25, 31.2), (3.75, 32.1), (3.1, 33.0), (2.35, 34.0), (1.65, 34.9), (1.1, 35.8), (.72, 36.7), (.45, 37.7), (.32, 38.6)]
LITTLE = [(2.15, 20.9), (2.5, 21.25), (2.82, 21.8), (2.95, 22.4), (2.85, 23.0), (2.5, 23.6), (1.95, 24.25), (1.35, 24.9), (.85, 25.55), (.5, 26.2), (.3, 26.9), (.22, 27.5)]
MIDDLE = 21.5


def _koko(W, x, y, r, z=0.0, deep=.8, fine=True, star=False) -> None:
    """A gable like a round shell: an arch of brick with a white line in it, a green lip, and a field set back."""
    n = 9 if fine else 4
    if not fine:
        W.flat(_half(x, y, r, n), z, BLANK)
        W.plate(_ring(x, y, r, r + .13, n), z + .06, -deep, SHEET)
        return
    W.plate(_ring(x, y, r * .66, r, n), z, z - .30, BLANK)
    W.flat(_half(x, y, r * .67, n), z - .28, TRIM if star else BLANK)
    W.plate(_ring(x, y, r * .74, r * .86, n), z + .05, z - .02, TRIM)
    W.plate(_ring(x, y, r, r + .12, n), z + .09, z - deep, SHEET)
    if star:  # a dark flower of eight rays in a white eye
        q = r * .5
        W.flat(shapely.union_all([shapely.Polygon([(x, y + q * .56), *[(x + q * .5 * math.cos(a + e), y + q * .56 + q * .5 * math.sin(a + e)) for e in (-.16, .16)]]) for a in np.arange(8) * math.tau / 8]), z - .25, GLASS)


def _crown(M, S, u, v, a, n, y, r, turn=0.0, deep=.9, fine=True, star=False) -> None:
    """A ring of such gables."""
    for k in range(n):
        W = _side(M, S, u, v, a, turn + k * math.tau / n, 2 * r + .3)
        _koko(W, W.L / 2, y, r, 0, deep, fine, star)


def _cross(M, S, u, v, y, h) -> None:
    """A ball of gold and the cross of eight ends on it."""
    r = h * .125
    _turn(M, S, u, v, [(r * .45, y - r * 2.2), (r * .55, y - r), (r * .4, y - r * .6), (r, y + r * .2), (r * 1.05, y + r * .7), (r * .6, y + r * 1.5), (.07, y + r * 1.8)], 12, GILT, crease=1.4)
    o.cross(M, S.w(u, v), S.y + y + r * 1.6, h - r * 1.6, _dirs(S), "orthodox", False)


def _slit(W, x, w, y0, y1, fine=True) -> None:
    """A narrow window in a white frame, laid on: the glass lies behind the frame's edge."""
    if fine:
        W.plate(_arched(x, w + .34, y0 - .15, y1 + .17, 6).difference(_arched(x, w, y0, y1, 6)), .13, 0, TRIM)
    W.flat(_arched(x, w, y0, y1, 6), .03, GLASS)


def _big(M, S, u, v, dome, fine) -> None:
    """One of the four tall chapels: an octagon with steep white gables drawn on every side, a ring of round ones, a slimmer octagon, and the bulb."""
    foot, body, neck = _gon(u, v, 4.75), _gon(u, v, 4.25), _gon(u, v, 3.25)
    _solid(M, S, foot, 10.1, 12.0)
    _band(M, S, foot, [(0, 11.4), (.12, 11.4), (.22, 11.8), (.22, 12.0)])
    _frustum(M, S, _gon(u, v, 5.05), 11.95, body, 12.8, SHEET)
    _solid(M, S, body, 11, 19.0)
    for k, W in enumerate(_walls(M, S, body)):
        L, m = W.L, W.L / 2
        for x in (.17, L - .17):
            W.box(x - .17, x + .17, 12.6, 17.7, 0, .16, TRIM)
        if fine:
            for x in (.62, L - .62):
                W.box(x - .08, x + .08, 12.8, 16.4, 0, .1, TRIM)
            tri = shapely.Polygon([(.8, 12.9), (m, 17.5), (L - .8, 12.9)])
            W.plate(tri.difference(tri.buffer(-.24, join_style="mitre")).intersection(shapely.box(0, 13.3, L, 18)), .15, 0, TRIM)
            W.plate(shapely.box(m - .52, 12.9, m + .52, 15.6).difference(shapely.box(m - .34, 13.05, m + .34, 15.4)), .13, 0, TRIM)
            W.flat(shapely.box(m - .34, 13.05, m + .34, 15.4), .03, GLASS if k % 2 == 0 else TRIM)
            for i in range(7):  # the frieze
                x = L * (i + .5) / 7
                W.box(x - .13, x + .13, 18.05, 18.4, 0, .1, TRIM)
    _band(M, S, body, [(0, 17.6), (.2, 17.6), (.2, 17.85), (0, 17.9)])
    _band(M, S, body, [(0, 18.5), (.15, 18.5), (.32, 18.75), (.32, 19.0), (0, 19.02)])
    _band(M, S, body, [(.3, 19.0), (.42, 19.0), (.42, 19.12), (0, 19.3)], SHEET)
    _crown(M, S, u, v, 4.2, 8, 19.15, 1.5, 0, 1.2, fine)
    _crown(M, S, u, v, 3.95, 8, 20.0, .95, math.pi / 8, 1.0, fine)
    _frustum(M, S, _gon(u, v, 3.95), 19.3, _gon(u, v, 3.3), 21.9, SHEET)
    _solid(M, S, neck, 19.2, 27.1)
    for k, W in enumerate(_walls(M, S, neck)):
        L = W.L
        for x in (.13, L - .13):
            W.box(x - .13, x + .13, 21.6, 25.4, 0, .12, TRIM)
        _slit(W, L / 2, .5, 22.4, 24.7, fine)
        if fine:
            z = shapely.Polygon([(L / 2 - .9, 25.55), (L / 2, 26.25), (L / 2 + .9, 25.55)])
            W.plate(z.difference(z.buffer(-.14, join_style="mitre")), .1, 0, TRIM)
    _band(M, S, neck, [(0, 25.3), (.16, 25.3), (.16, 25.5), (0, 25.52)])
    _band(M, S, neck, [(0, 26.3), (.12, 26.3), (.3, 26.7), (.45, 26.8), (.45, 27.1), (0, 27.12)])
    _lace(M, S, _gon(u, v, 3.7), 27.3, .5, .1, .32, fine)
    M.level([S.w(*p) for p in _gon(u, v, 3.7)], S.y + 27.3, SHEET)
    B = Bulb(M, S, u, v, BIG)
    q = 1 if fine else .5
    if dome == "wound":
        B.gores(16, ["#2f7146", "#d8c489"], 1.75, [.42], int(26 * q), k=7 if fine else 4)
    elif dome == "waves":
        B.waves(22 if fine else 12, 20, ["#f1ebe2", "#b9283f"], .8, .13)
    elif dome == "stripes":
        B.gores(32, ["#2b5f9c", "#eef0ee"], .32, [.30], int(24 * q), k=5 if fine else 3)
    else:
        B.scales(24 if fine else 16, 22 if fine else 14, lambda i, j: "#a4343a" if (i + (j + 1) // 2) % 2 else "#2a6a4a", .42)
    _cross(M, S, u, v, 39.0, 5.0)


def _small(M, S, u, v, dome, fine) -> None:
    """One of the four in the corners between them: three rings of gables, a round drum, a bulb."""
    _solid(M, S, _gon(u, v, 3.6), 11.5, 12.6)
    for a, y, r, t in ((3.55, 12.35, 1.38, 0), (3.2, 13.75, 1.3, math.pi / 8), (2.8, 15.05, 1.12, 0)):
        _crown(M, S, u, v, a, 8, y, r, t, 1.1, fine)
    _turn(M, S, u, v, [(3.3, 12.4), (3.15, 13.8), (2.8, 15.1), (2.5, 16.2), (2.2, 17.0)], 24 if fine else 10, SHEET)
    _turn(M, S, u, v, [(2.2, 16.8), (2.2, 20.6)], 28 if fine else 12, BLANK)
    for y in (17.0, 19.9):
        _turn(M, S, u, v, [(2.2, y - .02), (2.33, y), (2.33, y + .16), (2.2, y + .18)], 28 if fine else 12, TRIM, crease=.3)
    _turn(M, S, u, v, [(2.2, 20.2), (2.3, 20.25), (2.48, 20.5), (2.48, 20.7)], 28 if fine else 12, TRIM, crease=.3)
    if fine:
        for k in range(8):
            W = _side(M, S, u, v, 2.17, k * math.tau / 8 + .2, 1)
            _slit(W, .5, .32, 17.9, 19.4)
    _lace(M, S, _gon(u, v, 2.5, 20 if fine else 10), 21.0, .42, .06, .4, fine)
    M.level([S.w(*p) for p in _gon(u, v, 2.5, 20 if fine else 10)], S.y + 21.0, SHEET)
    B = Bulb(M, S, u, v, LITTLE)
    if dome == "wound":
        B.gores(30 if fine else 16, ["#3c7a4c", "#b9bf83"], 1.5, [.05, .24], 22 if fine else 12, [1.5, 1], 5 if fine else 3)
    elif dome == "shingles":
        B.scales(20 if fine else 14, 17 if fine else 12, lambda i, j: "#9a4a49" if j % 2 else "#2f616b", .15, 0, True)
    elif dome == "net":
        B.scales(16 if fine else 12, 13 if fine else 10, lambda i, j: "#d5a02f", .24, 0, False, "#276a4c")
    else:
        B.scales(20 if fine else 14, 17 if fine else 12, lambda i, j: "#d9a732" if j % 2 else "#2b6b4a", .36)
    _cross(M, S, u, v, 27.9, 4.6)


def _tent(M, S, fine) -> None:
    """The church in the middle: two octagons, a hill of round gables, and the tent, up to a small bulb of gold."""
    u, v = MIDDLE, 0
    low, high, shaft = _gon(u, v, 6.9), _gon(u, v, 6.3), _gon(u, v, 4.3)
    _solid(M, S, low, 11.5, 22.2)
    _solid(M, S, high, 22, 28.6)
    for pts, y0, y1 in ((low, 12.4, 21.3), (high, 22.6, 27.9)):
        for W in _walls(M, S, pts):
            L, m = W.L, W.L / 2
            for x in (.35, L - .35):
                W.box(x - .3, x + .3, y0, y1, 0, .28, BLANK)
                if fine:
                    for y in np.arange(y0 + .6, y1 - .3, 1.3):  # white rings on the shafts in the corners
                        W.box(x - .36, x + .36, y, y + .45, 0, .36, TRIM)
            h = y1 - y0
            _slit(W, m, .85, y0 + h * .18, y0 + h * .62, fine)
            if fine:
                a = _half(m, y0 + h * .66, 1.35, 9)
                W.plate(a.difference(_half(m, y0 + h * .66, 1.1, 9)), .16, 0, TRIM)
                for x in (m - 1.3, m + 1.3):
                    W.box(x - .12, x + .12, y0 + .3, y0 + h * .66, 0, .16, TRIM)
                    _slit(W, m + (x - m) * 1.38, .28, y0 + h * .2, y0 + h * .5)
        _band(M, S, pts, [(0, y1), (.2, y1), (.45, y1 + .4), (.45, y1 + .65), (0, y1 + .7)])
    _frustum(M, S, _gon(u, v, 7.4), 21.95, high, 23.0, SHEET)
    for y, r in ((28.5, .55), (29.1, .85)):
        _band(M, S, high, [(0, y - .35), (r - .25, y - .35), (r, y), (r, y + .22), (0, y + .24)])
    _band(M, S, high, [(.8, 29.3), (1.0, 29.3), (1.0, 29.45), (0, 29.8)], SHEET)
    M.level([S.w(*p) for p in high], S.y + 29.8, SHEET)
    if fine:
        for W in _walls(M, S, high):
            for i in range(9):
                x = W.L * (i + .5) / 9
                W.box(x - .15, x + .15, 28.05, 28.35, 0, .35, TRIM)
    # the hill of gables, one ring behind the other and each over the gaps of the last
    for a, n, y, r, t, eye in ((6.15, 16, 29.7, 1.12, math.pi / 16, False), (5.75, 8, 30.75, 1.75, 0, True), (5.35, 8, 32.4, 1.6, math.pi / 8, True), (5.05, 16, 34.0, .9, math.pi / 16, False), (4.85, 8, 35.0, 1.5, 0, True), (4.62, 8, 36.6, 1.35, math.pi / 8, True)):
        _crown(M, S, u, v, a, n, y, r, t, 1.6, fine, eye)
    _turn(M, S, u, v, [(5.7, 29.7), (5.2, 31.2), (4.75, 33.0), (4.45, 34.8), (4.35, 36.6), (4.3, 38.4)], 32 if fine else 12, BLANK)
    _solid(M, S, shaft, 36, 39.6)
    _band(M, S, shaft, [(0, 38.4), (.2, 38.4), (.5, 38.9), (.5, 39.2), (.72, 39.35), (.72, 39.7), (0, 39.75)])
    _band(M, S, shaft, [(.7, 39.7), (.86, 39.7), (.86, 39.88), (0, 40.2)], SHEET)
    M.level([S.w(*p) for p in shaft], S.y + 40.2, SHEET)
    _crown(M, S, u, v, 4.15, 16, 40.1, .74, math.pi / 16, .8, fine)
    _crown(M, S, u, v, 3.95, 8, 40.75, .95, 0, .9, fine)
    A, B, y0, y1 = _gon(u, v, 3.95), _gon(u, v, .92), 40.1, 52.4
    _frustum(M, S, A, y0, B, y1, BLANK)
    at = lambda k, x, t, z: (lambda p, q, w: (*(c := np.array(S.w(*(p + (q - p) * x))) + w * z)[:1], S.y + y0 + (y1 - y0) * t, c[1]))(
        np.array(A[k]) * (1 - t) + np.array(B[k]) * t, np.array(A[(k + 1) % 8]) * (1 - t) + np.array(B[(k + 1) % 8]) * t, S.e * math.cos(-k * math.tau / 8) + np.array([-S.e[1], S.e[0]]) * math.sin(-k * math.tau / 8))
    for k in range(8):
        c = S.w(u, v)
        rows = 15 if fine else 0
        for j in range(rows):
            t, w = (j + .7) / rows, (3.27 * (1 - (j + .7) / rows) + .76 * (j + .7) / rows)
            for x, hue in [(.0, "#e6c873" if j % 2 else "#f0ebdd")] + [(.5 + e * min(.27, .6 / w), h) for e, h in ((-1, "#e6c873"), (1, "#e6c873"))] * (w > 1.1) + [(.5, "#3d8f68")] * (j % 2):  # glazed knobs in rows
                paint(M, hue)
                s, m = .15 if x else .19, at(k, x, t, 0)
                T = [at(k, x + e / w, t + f / (y1 - y0), 0) for e, f in ((-s, -s), (s, -s), (s, s), (-s, s))]
                tip = at(k, x, t + .02, .2)
                for a, b in zip(T, T[1:] + T[:1]):
                    o.pane(M, [a, b, tip], ACCENT, (c[0], m[1], c[1]))
    for t in (.33, .66) if fine else ():
        pts = [tuple(np.array(a) * (1 - t) + np.array(b) * t) for a, b in zip(A, B)]
        y = y0 + (y1 - y0) * t
        _band(M, S, pts, [(-.05, y - .08), (.1, y - .08), (.1, y + .08), (-.05, y + .1)])
    n = 24 if fine else 10
    _turn(M, S, u, v, [(1.0, 52.2), (1.25, 52.4), (1.25, 52.65), (.95, 52.8)], n, TRIM, crease=.3)
    _turn(M, S, u, v, [(.95, 52.7), (.95, 56.0)], n, BLANK)
    _crown(M, S, u, v, .97, 8, 53.0, .30, 0, .3, fine)
    for y in (54.0, 55.0, 55.7):
        _turn(M, S, u, v, [(.95, y - .02), (1.08, y), (1.08, y + .16), (.95, y + .18)], n, TRIM, crease=.3)
    _turn(M, S, u, v, [(1.0, 55.8), (1.3, 56.0), (1.3, 56.2), (1.0, 56.25)], n, GILT, crease=.3)
    _turn(M, S, u, v, [(1.0, 56.2), (1.55, 56.7), (1.86, 57.4), (1.9, 57.9), (1.75, 58.5), (1.35, 59.2), (.85, 59.9), (.45, 60.6), (.22, 61.3)], n, GILT, crease=1.4)
    _cross(M, S, u, v, 61.7, 5.0)


def _arcade(W, fine) -> None:
    """A stretch of the gallery: arches of brick below, a white parapet with painted panels, a row of windows under a gilded hem."""
    L = W.L
    n = max(1, round(L / 4.6))
    holes = []
    for i in range(n):
        x, w = L * (i + .5) / n, min(L / n - 1.1, 3.4)
        if w > 1:
            holes.append(_arched(x, w, W.S.low, 4.3 if w > 2.2 else 3.6, 9))
    face = shapely.box(0, W.S.low, L, 5.5)
    W.plate(face.difference(shapely.union_all(holes)) if holes else face, 0, -1.1, BLANK)
    with wearing(W.M, BLANK=(K.BRICK, "#87402e", 0)):
        W.flat(shapely.box(0, W.S.low, L, 5.4), -1.08, BLANK)
    if fine:
        for i, h in enumerate(holes):
            x0, _, x1, y1 = h.bounds
            m, r = (x0 + x1) / 2, (x1 - x0) / 2
            W.plate(_ring(m, y1 - r, r + .1, r + .32), .08, 0, BLANK)
            if i % 2 == 0:
                W.flat(_arched(m, 1.3, 0, 2.5), -1.02, TIMBER)
            else:
                W.flat(shapely.box(m - .45, 1.3, m + .45, 2.5), -1.02, GLASS)
                W.plate(shapely.box(m - .65, 1.1, m + .65, 2.7).difference(shapely.box(m - .45, 1.3, m + .45, 2.5)), -.98, -1.08, TRIM)
        for i in range(n + 1):  # piers between the arches, with sunk panels edged in white
            x = min(max(L * i / n, .5), L - .5)
            if L > 3:
                W.box(x - .42, x + .42, W.S.low, 5.0, 0, .12, BLANK)
                g = shapely.box(x - .26, 2.0, x + .26, 4.5)
                W.plate(g.difference(g.buffer(-.08, join_style="mitre")), .16, .1, TRIM)
                W.box(x - .5, x + .5, 1.2, 1.45, 0, .2, TRIM)
        for i in range(round(L / .5)):
            W.box(.5 * i + .1, .5 * i + .3, 5.0, 5.35, 0, .16, TRIM)
    W.box(0, L, 5.35, 5.7, -.3, .2, TRIM)
    # the parapet
    W.plate(shapely.box(0, 5.7, L, 7.35), 0, -.3, TRIM)
    W.box(0, L, 7.3, 7.5, -.35, .16, TRIM)
    k = max(1, round(L / 1.15))
    if fine:
        with wearing(W.M, BLANK=(K.PLASTER, "#b4513a", 0), IRON=(K.PLASTER, "#7f9f7a", 0)):
            for i in range(k):
                x, w = L * (i + .5) / k, L / k
                g = shapely.box(x - w * .38, 5.95, x + w * .38, 7.1)
                W.plate(g.difference(g.buffer(-.11, join_style="mitre")), .05, 0, BLANK)
                W.flat(shapely.Polygon([(x - w * .2, 6.52), (x, 6.2), (x + w * .2, 6.52), (x, 6.85)]), .04, BLANK)
                W.flat(shapely.box(x - .06, 6.46, x + .06, 6.6), .06, IRON)
    # the windows
    k = max(1, round(L / 1.9))
    holes = [_arched(L * (i + .5) / k, min(1.25, L / k - .5), 7.5, 9.35, 7) for i in range(k)]
    _open(W, shapely.box(0, 7.5, L, 10.0), holes, .45, BLANK, GLASS, .42 if fine else 0)
    if fine:
        for h in holes:
            x0, _, x1, y1 = h.bounds
            W.plate(_ring((x0 + x1) / 2, y1 - (x1 - x0) / 2, (x1 - x0) / 2 + .04, (x1 - x0) / 2 + .2, 7), .07, 0, TRIM)
        for i in range(k + 1):
            x = min(max(L * i / k, .16), L - .16)
            W.box(x - .15, x + .15, 7.5, 9.6, 0, .14, TRIM)


def _gallery(M, S, fine) -> None:
    for W in _walls(M, S, BASE):
        _arcade(W, fine)
    _band(M, S, BASE, [(0, 9.6), (.18, 9.65), (.4, 9.85), (.4, 10.0), (0, 10.02)])
    _lace(M, S, BASE, 10.2, .42, .42, .36, fine)
    inner = shapely.Polygon(BASE).buffer(-2.6, join_style="mitre")
    _band(M, S, BASE, [(.5, 10.12), (.62, 10.12), (.62, 10.26), (-.3, 10.5), (-1.5, 11.1), (-1.5, 11.14)], SHEET)
    M.level([S.w(*p) for p in BASE], S.y + 10.48, SHEET)
    M.level([S.w(*p) for p in _loop(shapely.Polygon(BASE).buffer(-1.3, join_style="mitre"))], S.y + 11.1, SHEET)
    # the square block that carries the churches
    core = shapely.union_all([shapely.box(10.0, -11.4, 33.4, 11.4)])
    _solid(M, S, core, 10, 12.2, BLANK, SHEET)
    _band(M, S, core, [(0, 11.6), (.25, 11.75), (.25, 12.0), (0, 12.02)])
    _band(M, S, core, [(.2, 12.0), (.4, 12.0), (.4, 12.14), (-.4, 12.4)], SHEET)
    _frustum(M, S, _loop(shapely.box(10.4, -11, 33, 11)), 12.38, _loop(shapely.box(14.5, -7, 28.5, 7)), 13.8, SHEET)


def _porch(M, S, s, fine) -> None:
    """One of the two porches at the ends of the west side: four stout piers with hanging arches between them, under a green tent; and the stair that climbs from it."""
    u, v = 7.1, s * PORCH
    sq = shapely.box(u - 3.2, v - 3.1, u + 3.2, v + 3.1)
    for W in _walls(M, S, sq):
        m = W.L / 2
        face = shapely.box(0, W.S.low, W.L, 6.9)
        way = [_arched(m - .98, 1.86, 0, 4.7), _arched(m + .98, 1.86, 0, 4.7)]
        solid = face.difference(shapely.union_all([*way, shapely.box(m - 1.91, W.S.low, m + 1.91, 3.4)]))  # a double arch whose middle hangs free
        W.plate(solid, 0, -1.0, BLANK)
        _back(W, solid.intersection(shapely.box(1.0, W.S.low, W.L - 1.0, 9)), -1.0)
        if fine:
            for g in way:
                x0, _, x1, y1 = g.bounds
                W.plate(_ring((x0 + x1) / 2, y1 - .93, .93, 1.12, 8), .1, 0, TRIM)
            W.plate(_ring(m, 3.8, 2.05, 2.3, 12), .14, 0, TRIM)
            W.box(m - .16, m + .16, 3.0, 3.75, -.8, .08, TRIM)
            for x in (.62, W.L - .62):
                for y in (.5, 1.7, 2.9):
                    g = shapely.box(x - .4, y, x + .4, y + .95)
                    W.plate(g.difference(g.buffer(-.14, join_style="mitre")), .08, 0, TRIM)
            with wearing(M, BLANK=(K.PLASTER, "#e8dfd0", 0)):
                for i in range(9):
                    x = W.L * (i + .5) / 9
                    W.box(x - .2, x + .2, 5.75, 6.2, 0, .1, BLANK)
        for x in (.1, W.L - .1):
            W.box(x - .1, x + .1, 0, 6.6, 0, .1, TRIM)
        for y in (3.95, 5.45):
            W.box(0, 1.25, y - .22 if y < 5 else y, y if y < 5 else y + .2, 0, .16, TRIM)
            W.box(W.L - 1.25, W.L, y - .22 if y < 5 else y, y if y < 5 else y + .2, 0, .16, TRIM)
    _band(M, S, sq, [(0, 6.4), (.2, 6.5), (.35, 6.8), (.35, 7.0), (0, 7.02)])
    _lace(M, S, sq, 7.25, .5, .38, .34, fine)
    M.level([S.w(*p) for p in _loop(sq)], S.y + 5.2, TRIM, up=False)
    q = [_loop(shapely.box(u - a, v - a, u + a, v + a)) for a in (3.75, 2.4)]
    _frustum(M, S, q[0], 7.15, q[1], 8.7, PITCHED)
    _spire(M, S, q[1], 8.7, 14.0, u, v)
    _finial(M, S, u, v, 13.7)
    # the stair behind it
    v0, v1 = sorted((s * 16.2, s * 20.2))
    way = shapely.box(4.6, v0, 9.9, v1)
    for W in _walls(M, S, way):
        out = float(np.array(W.n) @ S.e)
        if abs(out) < .5:
            continue
        L = W.L
        rise = (lambda x: 6.6 + 1.4 * (x if (out < 0) == (s < 0) else L - x) / L)
        hole = _arched(L / 2, 2.5, W.S.low, 4.2)
        W.plate(shapely.Polygon([(0, W.S.low), (L, W.S.low), (L, 5.4), (0, 5.4)]).difference(hole), 0, -.8, BLANK)
        W.flat(hole, -.78, TIMBER)
        W.plate(shapely.Polygon([(0, 5.4), (L, 5.4), (L, rise(L)), (0, rise(0))]), .06, -.3, TRIM)
        if fine:
            with wearing(M, BLANK=(K.PLASTER, "#b4513a", 0)):
                for i in range(4):
                    a, b = L * (i + .14) / 4, L * (i + .86) / 4
                    g = shapely.Polygon([(a, 5.75), (b, 5.75), (b, rise(b) - .3), (a, rise(a) - .3)])
                    W.plate(g.difference(g.buffer(-.11, join_style="mitre")), .11, .05, BLANK)
        W.box(0, L, 5.35, 5.7, 0, .2, TRIM)
        _open(W, shapely.box(0, 6.0, L, 9.3), [_arched(L * (i + .5) / 2, 1.3, 6.9, 8.9) for i in range(2)], .4, BLANK, GLASS, .45 if fine else 0)
        W.box(0, L, 9.2, 9.45, 0, .3, TRIM)
    for a, b, e in ((4.2, 7.25, -1), (10.3, 7.25, 1)):
        quad(M, [(*(w := S.w(*p))[:1], S.y + y, w[1]) for p, y in (((a, v0), 9.4), ((a, v1), 9.4), ((b, v1), 11.0), ((b, v0), 11.0))], (0, 1, 0), SHEET)
    # and the tent over its landing
    v = s * 13.7
    _solid(M, S, shapely.box(u - 2.4, v - 2.4, u + 2.4, v + 2.4), 9.5, 11.6, BLANK)
    q = [_loop(shapely.box(u - a, v - a, u + a, v + a)) for a in (2.8, 1.7)]
    _lace(M, S, _loop(shapely.box(u - 2.4, v - 2.4, u + 2.4, v + 2.4)), 11.5, .4, .2, .34, fine)
    _frustum(M, S, q[0], 11.45, q[1], 12.6, PITCHED)
    _spire(M, S, q[1], 12.6, 16.2, u, v)
    _finial(M, S, u, v, 16.0)


def _finial(M, S, u, v, y, h=2.0) -> None:
    _turn(M, S, u, v, [(.12, y), (.16, y + h * .1), (.32, y + h * .25), (.12, y + h * .4), (.24, y + h * .55), (.09, y + h * .68), (.15, y + h * .8), (0, y + h)], 10, GILT, crease=1.2)


def _chapel(M, S, fine) -> None:
    """What was added to the north-east: the low chapels with their round ends, white with red pillars, and over the saint's own grave a drum with a ninth bulb."""
    apse = lambda u, v, r, u0: shapely.union_all([shapely.box(u0, v - r, u, v + r), shapely.Point(u, v).buffer(r, quad_segs=4)])
    with wearing(M, BLANK=(K.PLASTER, "#e3dac9", 0)):
        for g, top in ((shapely.box(31.2, -20.7, 39.05, -15.5), 6.4), (apse(41.6, -13.5, 2.6, 38), 5.2), (apse(42.3, -7.5, 3.4, 38), 5.6), (apse(39.6, 6.4, 2.5, 36), 5.2), (shapely.box(34.8, -11.5, 40.8, -3.4), 8.4), (shapely.Polygon([(34, 9), (41.3, 9.6), (39, 18), (34, 17.3)]), 6.2)):
            _solid(M, S, g, -1, top, BLANK, SHEET)
            _band(M, S, g, [(0, top - .5), (.2, top - .4), (.32, top - .1), (.32, top), (0, top + .02)])
            c = g.centroid
            p = _loop(g)
            _spire(M, S, p, top + .06, top + 1.5, c.x, c.y, SHEET, .4)
            for W in _walls(M, S, g, 1.6):
                n = max(1, round(W.L / 2.6))
                for i in range(n):
                    x = W.L * (i + .5) / n
                    W.flat(_arched(x, .8, 1.8, 3.8), .02, GLASS)
                    if fine:
                        with wearing(M, TRIM=(K.PLASTER, "#b4513a", 0)):
                            W.plate(_arched(x, 1.2, 1.6, 4.0).difference(_arched(x, .8, 1.8, 3.8)), .12, 0, TRIM)
                            for q in (W.L * i / n + .14, W.L * (i + 1) / n - .14):
                                W.box(q - .12, q + .12, .4, top - .5, 0, .14, TRIM)
                W.box(0, W.L, -.6, .4, 0, .12, TRIM)
    for a, b, r, top in ((41.6, -13.5, 2.6, 5.2), (42.3, -7.5, 3.4, 5.6), (39.6, 6.4, 2.5, 5.2)) if fine else ():  # what the round ends have of it
        for k in range(-3, 4):
            W = _side(M, S, a, b, r - .02, k * .42, .9)
            with wearing(M, TRIM=(K.PLASTER, "#b4513a", 0)):
                if k % 2:
                    W.box(.33, .57, .4, top - .5, 0, .14, TRIM)
                else:
                    _slit(W, .45, .6, 1.9, 3.7)
    u, v = 36.9, -12.9
    _turn(M, S, u, v, [(2.75, 6), (2.75, 8.8), (2.95, 9.0), (2.95, 9.25), (2.2, 9.9)], 24, TRIM, crease=.3)
    _crown(M, S, u, v, 2.45, 8, 9.3, .95, 0, .7, fine)
    _turn(M, S, u, v, [(2.15, 9), (2.15, 13.7)], 28 if fine else 12, BLANK)
    for y in (10.6, 11.0, 12.6, 13.0):
        _turn(M, S, u, v, [(2.15, y - .02), (2.27, y), (2.27, y + .16), (2.15, y + .18)], 28 if fine else 12, TRIM, crease=.3)
    if fine:
        for k in range(8):
            _slit(_side(M, S, u, v, 2.12, k * math.tau / 8, 1), .5, .32, 11.2, 12.5)
    _lace(M, S, _gon(u, v, 2.4, 20), 14.0, .42, .06, .4, fine)
    M.level([S.w(*p) for p in _gon(u, v, 2.4, 20)], S.y + 14.0, SHEET)
    B = Bulb(M, S, u, v, [(r * .93, (y - 20.9) * .92 + 13.9) for r, y in LITTLE])
    n = 11
    B.gores(2 * n, ["#3b7a4a", "#d3b765"], 1.1, [.06, .34], 22 if fine else 12, [1.7, 1], 5 if fine else 3)
    if fine:
        for i in range(n):
            for j in range(9):
                t = .1 + .075 * j
                a = (i + .315 + (.09 if j % 2 else -.09)) * math.tau / n + 1.1 * t
                paint(M, "#b3303a")
                q = [B.P(a + e * .062, t + f * .026, .0) for e, f in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                for x, y in zip(q, q[1:] + q[:1]):
                    o.pane(M, [x, y, B.P(a, t, .62)], ACCENT, B.P(a, t, -1))
    _cross(M, S, u, v, 20.4, 4.4)


def _belltower(M, S, fine) -> None:
    """The bell tower: a square foot, an octagon open under arches where the bells hang, and a steep tent with dormers."""
    c = np.mean(TOWER, 0)
    u, v = map(float, c)
    a = math.atan2(TOWER[1][1] - TOWER[0][1], TOWER[1][0] - TOWER[0][0])
    foot = [(u + x * math.cos(a) - y * math.sin(a), v + x * math.sin(a) + y * math.cos(a)) for x, y in ((-4.2, -4.1), (4.2, -4.1), (4.2, 4.1), (-4.2, 4.1))]
    for W in _walls(M, S, foot):
        L = W.L
        hole = _arched(L / 2, 2.4, 0, 3.6)
        _open(W, shapely.box(0, S.low, L, 9), [hole], .7, BLANK, TIMBER)
        for x in (.3, L - .3):
            W.box(x - .3, x + .3, 0, 8.2, 0, .2, TRIM)
        if fine:
            for i in range(4):
                g = shapely.box(L * (i + .5) / 4 - .75, 5.3, L * (i + .5) / 4 + .75, 7.5)
                W.plate(g.difference(g.buffer(-.18, join_style="mitre")), .12, 0, TRIM)
            W.plate(_arched(L / 2, 3.0, 0, 3.95).difference(hole), .15, 0, TRIM)
            for i in range(14):
                x = L * (i + .5) / 14
                W.box(x - .15, x + .15, 8.0, 8.3, 0, .2, TRIM)
    for y in (4.6, 8.7):
        _band(M, S, foot, [(0, y - .4), (.2, y - .3), (.35, y), (.35, y + .2), (0, y + .22)])
    t = a + math.pi / 8
    _frustum(M, S, _loop(shapely.Polygon(foot).buffer(.5, join_style="mitre")), 8.9, _loop(shapely.Polygon(foot).buffer(-1.2, join_style="mitre")), 10.0, SHEET)
    M.level([S.w(*p) for p in _loop(shapely.Polygon(foot).buffer(-1.1, join_style="mitre"))], S.y + 9.98, SHEET)
    body = _gon(u, v, 3.3, 8, t)
    _solid(M, S, body, 9.5, 12.4, BLANK, LEVEL)
    _crown(M, S, u, v, 3.38, 8, 10.2, 1.1, a, .4, fine)
    for W in _walls(M, S, body):
        hole = _arched(W.L / 2, 1.75, 12.4, 16.8)
        W.plate(shapely.box(0, 12.3, W.L, 18.2).difference(hole), 0, -.7, BLANK)
        _back(W, shapely.box(.29, 12.3, W.L - .29, 17.1).difference(hole), -.7)
        for x in (.18, W.L - .18):
            W.box(x - .16, x + .16, 12.4, 17.2, 0, .16, TRIM)
        if fine:
            W.plate(_ring(W.L / 2, 16.8 - .875, .875, 1.1, 9), .12, 0, TRIM)
            W.box(W.L / 2 - .87, W.L / 2 + .87, 13.3, 13.42, -.3, -.2, IRON)
    _turn(M, S, u, v, [(0, 14.0), (.85, 14.0), (.62, 14.7), (.5, 15.3), (.2, 15.6), (0, 15.6)], 16, IRON)
    M.level([S.w(*p) for p in body], S.y + 17.0, BLANK, up=False)
    _band(M, S, body, [(0, 12.1), (.2, 12.2), (.2, 12.45), (0, 12.47)])
    _band(M, S, body, [(0, 17.3), (.2, 17.4), (.45, 17.9), (.45, 18.2), (0, 18.22)])
    _crown(M, S, u, v, 3.45, 8, 18.2, 1.05, a, .9, fine)
    _solid(M, S, _gon(u, v, 3.0, 8, t), 18, 19, BLANK, SHEET)
    A, B = _gon(u, v, 3.2, 8, t), _gon(u, v, .62, 8, t)
    _frustum(M, S, A, 18.9, B, 29.4, PITCHED)
    for f, w in ((.12, .95), (.42, .7), (.68, .45)):
        for k in range(8):
            if (k + int(f * 10)) % 2:
                W = _side(M, S, u, v, (3.2 * (1 - f) + .62 * f) + .12, a + k * math.tau / 8, w)
                y = 18.9 + 10.5 * f
                _open(W, shapely.Polygon([(0, y), (w, y), (w, y + w * 1.1), (w / 2, y + w * 1.9), (0, y + w * 1.1)]), [_arched(w / 2, w * .5, y + .1, y + w * 1.15, 5)], w * .9, TRIM, GLASS)
                quad(M, [W.P(-.06, y + w * 1.05, .1), W.P(w / 2, y + w * 1.95, .1), W.P(w / 2, y + w * 1.95, -.9), W.P(-.06, y + w * 1.05, -.9)], (0, 1, 0), SHEET)
                quad(M, [W.P(w + .06, y + w * 1.05, .1), W.P(w / 2, y + w * 1.95, .1), W.P(w / 2, y + w * 1.95, -.9), W.P(w + .06, y + w * 1.05, -.9)], (0, 1, 0), SHEET)
    _turn(M, S, u, v, [(.75, 29.2), (.75, 29.5), (.5, 29.6), (.5, 30.5), (.62, 30.6)], 16, TRIM, crease=.3)
    _turn(M, S, u, v, [(.5, 30.55), (.8, 30.9), (.95, 31.3), (.85, 31.75), (.55, 32.2), (.25, 32.7), (.12, 33.1)], 16, GILT, crease=1.4)
    _cross(M, S, u, v, 33.2, 2.6)


def _basil(M, S, fine) -> None:
    _gallery(M, S, fine)
    _tent(M, S, fine)
    for u, v, dome in ((22.15, -13.6, "wound"), (36.0, .3, "stripes"), (21.5, 14.2, "spikes"), (5.95, .1, "waves")):
        _big(M, S, u, v, dome, fine)
    for u, v, dome in ((13.2, -7.5, "wound"), (30.3, -7.3, "shingles"), (30.2, 7.6, "net"), (13.1, 7.4, "spikes")):
        _small(M, S, u, v, dome, fine)
    for s in (-1, 1):
        _porch(M, S, s, fine)
    _chapel(M, S, fine)
    _belltower(M, S, fine)


# ------------------------------------------------------------------------------------------------ Hagia Sophia

HEART = 56.0  # how far in the middle of its dome is
HALL = (17.5, 95.0, -37.6, 36.4)  # aisles and galleries: from, to, and their two sides


def _long(M, S, s, v, u0, u1) -> Wall:
    """A wall that looks to the side s, from u0 to u1."""
    return Wall(M, S, (u0, s * v), (u1, s * v)) if s > 0 else Wall(M, S, (u1, s * v), (u0, s * v))


def _lead(M, S, pts, kind=PITCHED, seam=0.0) -> None:
    """A slope of lead: corners as (u, v, height), with raised seams that run from its first edge to its last."""
    q = [(*(w := S.w(a, b))[:1], S.y + y, w[1]) for a, b, y in pts]
    quad(M, q, (0, 1, 0), kind)
    if seam and len(q) == 4:
        a, b, c, d = map(np.array, q)
        n = int(np.linalg.norm(b - a) / seam)
        for i in range(1, n):
            p, r = a + (b - a) * i / n, d + (c - d) * i / n
            e = (b - a) / np.linalg.norm(b - a) * .05
            up = np.array([0, .09, 0])
            quad(M, [p - e, p + up, r + up, r - e], (-e[0], .4, -e[2]), kind)
            quad(M, [p + e, p + up, r + up, r + e], (e[0], .4, e[2]), kind)


def _cap(M, S, u, v, r, y, rise, ribs=0, n=48, start=0.0, sweep=math.tau, kind=PITCHED) -> list:
    """A dome of lead that is a piece of a ball, with the seams of its sheets."""
    R = (r * r + rise * rise) / (2 * rise)
    a = np.linspace(math.asin(min(r / R, 1)), 0, 13)
    prof = [(max(R * math.sin(t), 0), S.y + y + R * math.cos(t) - (R - rise)) for t in a]
    o.lathe(M, S.w(u, v), prof, n, kind, start, sweep)
    if ribs:
        o.ribs(M, S.w(u, v), prof[:-2], ribs, .11, kind, start, .1)
    return prof


def _alem(M, S, u, v, y, h) -> None:
    """The gilded balls and the moon on top of a dome or a minaret."""
    _turn(M, S, u, v, [(h * .16, y), (h * .12, y + h * .08), (h * .04, y + h * .14), (h * .12, y + h * .25), (h * .04, y + h * .36), (h * .085, y + h * .45), (h * .03, y + h * .54), (h * .05, y + h * .6), (h * .02, y + h * .66), (h * .02, y + h * .78)], 14, GILT, crease=1.2)
    r = h * .11
    c, d = S.w(u, v), _dirs(S)
    P = lambda t, q, z: (c[0] + d[0] * math.cos(t) * q - d[1] * z, S.y + y + h * .88 + math.sin(t) * q, c[1] + d[1] * math.cos(t) * q + d[0] * z)
    a = np.linspace(math.pi / 2 + .5, math.pi / 2 + math.tau - .5, 15)
    for i, (s, t) in enumerate(zip(a, a[1:])):
        w0, w1 = (r * .42 * math.sin(math.pi * k / 14) for k in (i, i + 1))
        for z in (.03, -.03):
            quad(M, [P(s, r - w0, z), P(s, r, z), P(t, r, z), P(t, r - w1, z)], (-d[1] * z, 0, d[0] * z), GILT)


def _panes(W, x0, x1, y0, y1, k, w, face=None, deep=.5, kind=BLANK, fine=True, z=0.0) -> None:
    """A wall with k round-headed windows in a row, latticed."""
    holes = [_arched(x0 + (x1 - x0) * (i + .5) / k, w, y0, y1, 7) for i in range(k)]
    _open(W, face, holes, deep, kind, GLASS, .5 if fine else 0, z)


def _minaret(M, S, u, v, foot, base, r, balcony, shaft, tip, kind, sides, fine) -> None:
    """A square foot, a skirt that narrows, a shaft of so many sides, a balcony on rows of small niches, a slimmer shaft and a steep cone of lead."""
    c, n = S.w(u, v), sides
    sq = _gon(u, v, foot, 4)
    _solid(M, S, sq, S.low, base, ACCENT)
    _band(M, S, sq, [(0, base - .5), (.2, base - .4), (.2, base), (0, base + .05)])
    ring = [r * 1.15 / math.cos(math.pi / n)] * n
    t = [math.pi / n - k * math.tau / n for k in range(n)]
    low = [(u + foot / max(abs(math.cos(q)), abs(math.sin(q))) * math.cos(q), v + foot / max(abs(math.cos(q)), abs(math.sin(q))) * math.sin(q)) for q in t]
    top = [(u + R * math.cos(q), v + R * math.sin(q)) for R, q in zip(ring, t)]
    y = base + foot * 1.9
    _frustum(M, S, low, base, top, y, TRIM if kind != BLANK else ACCENT)
    M.level([S.w(*p) for p in sq], S.y + base + .02, ACCENT)
    f = dict(lobes=n, depth=.045) if n > 12 else {}
    m = n * 6 if f and fine else n * 2 if f else n
    _turn(M, S, u, v, [(r * 1.18, y - .1), (r * 1.18, y + .5), (r * 1.02, y + .7)], 24, TRIM, crease=.3)
    _turn(M, S, u, v, [(r, y), (r * .95, balcony - 1.7)], m, kind, start=math.pi / n, crease=.1, **f)
    q = [(r * .95, balcony - 1.7), (r * 1.08, balcony - 1.5), (r * 1.08, balcony - 1.2), (r * 1.22, balcony - 1.05), (r * 1.22, balcony - .75), (r * 1.38, balcony - .6), (r * 1.38, balcony - .3), (r * 1.52, balcony - .15), (r * 1.52, balcony + .05), (r * .8, balcony + .06)]
    _turn(M, S, u, v, q, 32 if fine else 12, TRIM, crease=.3, **(dict(lobes=16, depth=.05) if fine else {}))
    _turn(M, S, u, v, [(r * 1.46, balcony), (r * 1.46, balcony + 1.05), (r * 1.5, balcony + 1.1), (r * 1.5, balcony + 1.2), (r * 1.38, balcony + 1.2), (r * 1.38, balcony)], 24 if fine else 12, TRIM, crease=.3)
    _turn(M, S, u, v, [(r * .8, balcony), (r * .77, shaft - .8)], m, kind, start=math.pi / n, crease=.1, **f)
    _turn(M, S, u, v, [(r * .77, shaft - .8), (r * .86, shaft - .6), (r * .86, shaft - .3), (r * .97, shaft - .1), (r * .97, shaft)], 24, TRIM, crease=.3)
    with wearing(M, PITCHED=(K.METAL, "#5c656c", 0)):
        _turn(M, S, u, v, [(r * 1.02, shaft - .04), (r * .9, shaft + .5), (r * .08, tip)], 24 if fine else 12, PITCHED)
    M.level([S.w(*p) for p in _gon(u, v, r * .98, 16)], S.y + shaft - .04, TRIM, up=False)
    W = _side(M, S, u, v, r * .76, math.pi, 1)
    W.flat(_arched(.5, .7, balcony + .1, balcony + 2.0), .06, GLASS)
    _alem(M, S, u, v, tip - .15, 2.0)


def _great_dome(M, S, fine) -> None:
    """The square it stands on, forty short buttresses with forty windows between them, and the shallow shell."""
    u, n = HEART, 40
    sq = shapely.box(u - 20.2, -22.4, u + 20.2, 22.4)
    for W in _walls(M, S, sq):
        side = abs(float(np.array(W.n) @ S.e)) < .5
        face = shapely.box(0, 22, W.L, 41.0)
        W.plate(face, 0, -.4, BLANK)
        if not side:  # over the half domes: the edge of the great arch
            W.plate(_ring(W.L / 2, 24.2, 15.6, 16.6, 24).intersection(face), .35, 0, BLANK)
            for x in (3.2, W.L - 3.2):
                W.flat(_arched(x, 1.2, 36.2, 38.8), .03, GLASS)
                W.plate(_arched(x, 1.7, 36, 39.1).difference(_arched(x, 1.2, 36.2, 38.8)), .12, 0, BLANK)
    _band(M, S, sq, [(0, 40.2), (.25, 40.3), (.6, 40.9), (.6, 41.2), (0, 41.22)])
    A = [(u + 20.8 * a, 23.0 * b) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    B = [(u + 14.2 * a, 14.2 * b) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        j = (i + 1) % 4
        _lead(M, S, [(*A[i], 41.2), (*A[j], 41.2), (*B[j], 42.4), (*B[i], 42.4)], PITCHED, .9 if fine else 0)
    dark = (K.PLASTER, "#7e766e", 0)
    with wearing(M, BLANK=dark):
        _turn(M, S, u, 0, [(16.75, 41.2), (16.75, 46.6)], 80 if fine else 32, BLANK)
        for k in range(n):
            t = (k + .5) * math.tau / n
            W = _side(M, S, u, 0, 16.7, t, 2.62)
            m = W.L / 2
            if fine or k % 2 == 0:
                e = 1 if fine else 2
                P = lambda x, y, z: W.P(m + x * e, y, z)
                for x, s in ((-.55, -1), (.55, 1)):
                    quad(M, [P(x, 41.3, -.2), P(x, 41.3, 2.35), P(x, 44.9, 2.35), P(x, 46.2, -.2)], (W.d[0] * s, 0, W.d[1] * s), BLANK)
                quad(M, [P(-.55, 41.3, 2.35), P(.55, 41.3, 2.35), P(.55, 44.9, 2.35), P(-.55, 44.9, 2.35)], W.face, BLANK)
                quad(M, [P(-.7, 44.86, 2.55), P(.7, 44.86, 2.55), P(.7, 46.3, -.2), P(-.7, 46.3, -.2)], (W.n[0], 2, W.n[1]), PITCHED)
                quad(M, [P(-.7, 44.72, 2.55), P(.7, 44.72, 2.55), P(.7, 44.86, 2.55), P(-.7, 44.86, 2.55)], W.face, PITCHED)
            W = _side(M, S, u, 0, 16.72, k * math.tau / n, 2.5)
            W.flat(_arched(1.25, 1.35, 42.3, 45.7, 6), .06, GLASS)
            if fine:
                W.plate(_ring(1.25, 45.7 - .675, .675, .95, 6), .5, 0, BLANK)
                for y in (43.1, 43.9, 44.7):
                    W.box(.6, 1.9, y - .03, y + .03, .06, .12, TRIM)
                W.box(1.21, 1.29, 42.3, 45.6, .06, .12, TRIM)
        _turn(M, S, u, 0, [(16.7, 46.1), (17.3, 46.35), (17.3, 46.6), (16.6, 46.9)], 80 if fine else 32, PITCHED, crease=.4)
    _cap(M, S, u, 0, 16.7, 46.75, 8.85, 40 if fine else 0, 80 if fine else 32)
    _turn(M, S, u, 0, [(1.3, 55.3), (1.2, 55.7), (.5, 56.0)], 20, PITCHED)
    _turn(M, S, u, 0, [(1.0, 55.6), (1.25, 56.1), (1.0, 56.7), (.5, 57.1)], 24 if fine else 10, GILT, lobes=12, depth=.12)
    _alem(M, S, u, 0, 57.0, 3.6)


def _flank(M, S, s, fine) -> None:
    """One long side: the great arch with its wall of windows between two towers that are buttresses, and below it the galleries."""
    u0, u1, _, _ = HALL
    v = 37.6 if s < 0 else 36.4
    # the great arch and what fills it
    a, b = 45.1, 66.9
    W = _long(M, S, s, 27.4, a - .3, b + .3)
    m = W.L / 2
    hole = _half(m, 27.6, 10.4, 20).union(shapely.box(m - 10.4, 22, m + 10.4, 27.7))
    W.plate(shapely.box(0, 22, W.L, 40.4).difference(hole), 0, -4.6, BLANK)
    if fine:
        W.plate(_ring(m, 27.6, 10.4, 11.15, 20).intersection(shapely.box(0, 0, W.L, 99)), .22, 0, BLANK)
    T = _long(M, S, s, 22.9, a - .3, b + .3)
    holes = [_arched(m + (i - 3) * 2.72, 1.5, 27.6, 30.6, 7) for i in range(7)] + [_arched(m + (i - 2) * 2.72, 1.5, 32.0, 35.4, 7) for i in range(5)]
    _open(T, hole, holes, .55, SHEET, GLASS, .42 if fine else 0)
    if fine:
        for h in holes:
            x0, y0, x1, y1 = h.bounds
            with wearing(M, BLANK=(K.PLASTER, "#d7b9a4", 0)):
                T.plate(h.buffer(.2, join_style="mitre").difference(h).intersection(shapely.box(0, y0, 99, 99)), .07, 0, BLANK)
        T.box(m - 10.2, m + 10.2, 31.1, 31.4, 0, .3, TRIM)
    _lead(M, S, [(a, s * 28.1, 40.4), (b, s * 28.1, 40.4), (b, s * 22, 41.25), (a, s * 22, 41.25)], PITCHED, .9 if fine else 0)
    W.box(0, W.L, 40.0, 40.42, 0, .55, TRIM)
    # the towers
    with wearing(M, BLANK=(K.PLASTER, "#c9957d", 0)):
        for p, q in ((37.5, 45.0), (67.0, 74.6)):
            body = shapely.box(p, min(s * 21, s * 35.6), q, max(s * 21, s * 35.6))
            for W in _walls(M, S, body):
                W.plate(shapely.box(0, 14, W.L, 37.2), 0, -.4, BLANK)
                if fine:
                    ends = abs(float(np.array(W.n) @ S.e)) < .5
                    for y in (24.6, 28.2, 31.8, 35.0):
                        for x in ([W.L * .5] if ends else [W.L * .3, W.L * .7]):
                            W.flat(shapely.box(x - .22, y, x + .22, y + .95), .02, GLASS)
                            W.plate(shapely.box(x - .36, y - .12, x + .36, y + 1.1).difference(shapely.box(x - .22, y, x + .22, y + .95)), .08, 0, BLANK)
            _band(M, S, body, [(0, 36.7), (.18, 36.8), (.35, 37.1), (.35, 37.35), (0, 37.37)])
            _lead(M, S, [(p - .3, s * 35.9, 37.35), (q + .3, s * 35.9, 37.35), (q + .3, s * 21, 40.2), (p - .3, s * 21, 40.2)], PITCHED, .9 if fine else 0)
            for e, u in ((-1, p), (1, q)):  # what closes the wedge under that roof
                quad(M, [(*(w := S.w(u + e * .02, s * z))[:1], S.y + y, w[1]) for z, y in ((35.6, 37.2), (21, 37.2), (21, 40.15))], (S.e[0] * e, 0, S.e[1] * e), BLANK)
            # the turret at its outer end, under a round roof, with a flower of plaster on its brow
            g = shapely.box(p + .35, min(s * 30.2, s * 35.75), q - .35, max(s * 30.2, s * 35.75))
            for W in _walls(M, S, g):
                L, ends = W.L, abs(float(np.array(W.n) @ S.e)) < .5
                r = L / 2
                W.plate(shapely.box(0, 36, L, 39.4).union(shapely.affinity.scale(_half(r, 39.4, r, 14), 1, .72, origin=(r, 39.4)) if ends else shapely.box(0, 39, L, 39.4)), 0, -.3, BLANK)
                if ends:
                    W.box(0, L, 38.9, 39.2, 0, .18, TRIM)
                    if fine:
                        W.plate(shapely.Point(r, 40.1).buffer(1.25, quad_segs=6).difference(shapely.Point(r, 40.1).buffer(1.02, quad_segs=6)), .16, 0, TRIM)
                        for k in range(6):
                            W.plate(shapely.Point(r + .6 * math.cos(k * math.pi / 3), 40.1 + .6 * math.sin(k * math.pi / 3)).buffer(.27, quad_segs=3), .09, 0, TRIM)
            r, c = (q - p) / 2 - .1, (p + q) / 2
            A = [(c + r * math.cos(t), 39.5 + r * .74 * math.sin(t)) for t in np.linspace(0, math.pi, 13)]
            for (x0, y0), (x1, y1) in zip(A, A[1:]):
                quad(M, [(*(w := S.w(x, s * z))[:1], S.y + y, w[1]) for x, y, z in ((x0, y0, 30.0), (x1, y1, 30.0), (x1, y1, 36.0), (x0, y0, 36.0))], (S.e[0] * (x0 + x1 - 2 * c), 2.0, S.e[1] * (x0 + x1 - 2 * c)), PITCHED)
            for z, f in ((36.0, s), (30.0, -s)):
                for (x0, y0), (x1, y1) in zip(A, A[1:]):
                    quad(M, [(*(w := S.w(x, s * z))[:1], S.y + y, w[1]) for x, y in ((x0, y0), (x1, y1), (c + (x1 - c) * .93, 39.5 + (y1 - 39.5) * .93 - .1), (c + (x0 - c) * .93, 39.5 + (y0 - 39.5) * .93 - .1))], (-S.e[1] * f, 0, S.e[0] * f), PITCHED)
    # galleries over aisles: a wall of stone and plaster with round gables where their vaults end
    W = _long(M, S, s, v, u0, u1)
    X = lambda u: u - u0 if s > 0 else u1 - u
    gables = [(27.3, 6.0), (50.2, 4.7), (61.8, 4.7), (84.6, 6.0)]
    stone = shapely.box(0, S.low, W.L, 11.0)
    low = [_arched(X(u) + e, 1.7, 5.2, 8.8, 7) for u, _ in gables for e in (-2.6, 0, 2.6)]
    _open(W, stone, low, .8, ACCENT, GLASS, .5 if fine else 0, .25)
    W.box(0, W.L, 10.9, 11.25, 0, .5, TRIM)
    wall, lit = shapely.box(0, 11, W.L, 18.6), []
    for u, r in gables:
        wall = wall.union(_half(X(u), 17.4, r, 14))
        lit += [_arched(X(u) + e, 2.05, 13.0, 17.3 + (2.6 if e == 0 else 1.6), 8) for e in (-2.5, 0, 2.5)]
    _open(W, wall, lit, .9, BLANK, GLASS, .55 if fine else 0)
    for u, r in gables:
        x = X(u)
        W.plate(_ring(x, 17.4, r - .1, r + .28, 14), .3, -.6, TRIM)
        if fine:
            for e in (-1.25, 1.25):
                W.box(x + e - .18, x + e + .18, 13.0, 18.9, -.3, .1, TRIM)
            W.box(x - r + .8, x + r - .8, 12.6, 12.95, 0, .25, TRIM)
        A = [(u + (r + .3) * math.cos(t), 17.4 + (r + .3) * math.sin(t)) for t in np.linspace(0, math.pi, 15)]
        for (x0, y0), (x1, y1) in zip(A, A[1:]):  # its vault runs in under lead
            quad(M, [(*(w := S.w(p, s * z))[:1], S.y + y, w[1]) for p, y, z in ((x0, y0, v + .3), (x1, y1, v + .3), (x1, y1, 22), (x0, y0, 22))], (S.e[0] * (x0 + x1 - 2 * u), 2.5, S.e[1] * (x0 + x1 - 2 * u)), PITCHED)
    W.box(0, W.L, 18.2, 18.62, 0, .45, TRIM)
    for a, b in zip(np.linspace(u0, u1, 7), np.linspace(u0, u1, 7)[1:]):
        _lead(M, S, [(a, s * (v + .5), 18.6), (b, s * (v + .5), 18.6), (b, s * 22.3, 24.2), (a, s * 22.3, 24.2)], PITCHED, 1.0 if fine else 0)


def _end(M, S, e, fine) -> None:
    """The way to one end, e being -1 for the west: stepped walls with round corners under small half domes, and the half dome over them."""
    at = lambda d: HEART + e * d
    plan = [(at(20), -22), (at(31.5), -22), (at(38.2), -14.5), (at(38.2), 14.5), (at(31.5), 22), (at(20), 22)]
    for W in _walls(M, S, plan):
        k = max(1, round(W.L / 3.4))
        face = shapely.box(0, 15, W.L, 30.2)
        if W.L > 14 and abs(float(np.array(W.n) @ S.e)) > .5:
            _panes(W, 0, W.L, 25.2, 28.4, k, 1.5, face, .6, BLANK, fine)
        elif abs(float(np.array(W.n) @ S.e)) > .3:
            _panes(W, 0, W.L, 25.4, 28.2, 3, 1.4, face, .6, BLANK, fine)
        else:
            _panes(W, 0, W.L, 25.4, 28.2, 3, 1.4, face, .6, BLANK, fine)
    _band(M, S, plan, [(0, 29.7), (.2, 29.8), (.45, 30.1), (.45, 30.35), (0, 30.37)])
    inner = _loop(shapely.Polygon(plan).buffer(.4, join_style="mitre"))
    M.level([S.w(*p) for p in inner], S.y + 30.34, PITCHED)
    n = 24
    c = at(17.8)
    _turn(M, S, c, 0, [(18.6, 30.3), (17.5, 31.3)], 64 if fine else 24, PITCHED)
    with wearing(M, BLANK=(K.PLASTER, "#b98c7a", 0)):
        _turn(M, S, c, 0, [(17.3, 30.3), (17.3, 34.4)], 64 if fine else 24, BLANK)
        for k in range(-5, 6):
            t = (0 if e > 0 else math.pi) + k * .27
            W = _side(M, S, c, 0, 17.28, t, 2.4)
            W.flat(_arched(1.2, 1.3, 31.6, 33.9, 6), .05, GLASS)
            if fine:
                W.plate(_arched(1.2, 1.9, 31.4, 34.2, 6).difference(_arched(1.2, 1.3, 31.6, 33.9, 6)), .2, 0, BLANK)
                for y in (32.3, 33.0):
                    W.box(.55, 1.85, y - .03, y + .03, .05, .12, TRIM)
            W = _side(M, S, c, 0, 17.28, t + .135, 1.0)
            W.box(.1, .9, 30.4, 33.7, 0, 1.0, BLANK, top=.8)
    _turn(M, S, c, 0, [(17.3, 34.1), (17.9, 34.3), (17.9, 34.55), (17.2, 34.8)], 64 if fine else 24, PITCHED, crease=.4)
    _cap(M, S, c, 0, 17.3, 34.7, 5.6, 40 if fine else 0, 64 if fine else 24)
    for s in (-1, 1):  # the corner niches
        x, y = at(27.2), s * 14.6
        _turn(M, S, x, y, [(6.6, 30.3), (6.6, 31.5), (6.9, 31.6), (6.9, 31.85), (6.5, 32.0)], 32 if fine else 14, BLANK, crease=.4)
        _cap(M, S, x, y, 6.6, 31.9, 3.4, 20 if fine else 0, 32 if fine else 14)


def _west(M, S, fine) -> None:
    """The way in: an outer porch of stone behind flying buttresses, and over it the gallery with its great window in three lights."""
    u0, _, v0, v1 = HALL
    W = Wall(M, S, (6.5, v0), (6.5, v1))
    X = lambda v: v - v0
    lit = [_arched(X(v), 1.8, 12.6, 16.8, 8) for v in (-31, -27.5, -19.5, -16.2, 14.9, 18.2, 26.3, 29.8)] + [_arched(X(v), 2.6, 11.6, 17.4 + (1.2 if v == -.6 else 0), 9) for v in (-4.1, -.6, 2.9)]
    face = shapely.box(0, S.low, W.L, 19.4)
    _open(W, face, lit, .8, BLANK, GLASS, .55 if fine else 0)
    with wearing(M, BLANK=(K.PLASTER, "#d0a48c", 0)):
        W.plate(_ring(X(-.6), 13.6, 5.9, 6.5, 14).intersection(shapely.box(0, 13.6, 99, 19.4)), .25, 0, BLANK)
    W.box(0, W.L, 18.9, 19.4, 0, .5, TRIM)
    k = np.linspace(-1, 1, 6)
    for a, b in zip(k, k[1:]):
        p = lambda t, r: v0 * -t * r if t < 0 else v1 * t * r
        _lead(M, S, [(6.0, p(a, 1.01), 19.4), (6.0, p(b, 1.01), 19.4), (17.8, 22.3 * b, 24.2), (17.8, 22.3 * a, 24.2)], PITCHED, 1.0 if fine else 0)
    for s, v in ((-1, v0), (1, v1)):
        W = _long(M, S, s, abs(v), 6.5, u0)
        x = W.L / 2
        _open(W, shapely.box(0, S.low, W.L, 19.0), [_arched(x, 1.9, 12.6, 16.8), _arched(x, 1.7, 5, 8.4)], .7, BLANK, GLASS, .5 if fine else 0)
        W.box(0, W.L, 18.7, 19.1, 0, .45, TRIM)
        q = [(6.0, v + s * .4, 19.4), (17.8, v + s * .4, 18.9), (17.8, s * 22.3, 24.2)]
        _lead(M, S, q)
    # the outer porch
    W = Wall(M, S, (-1.0, -35.9), (-1.0, 28.8))
    X = lambda v: v + 35.9
    doors = [-31.5, -21, -8.8, -1.7, 5.3, 16, 26.2]
    holes = [_arched(X(v), 2.7 if abs(v + 1.7) > 1 else 3.6, 0, 4.9 if abs(v + 1.7) > 1 else 6.0, 9) for v in doors] + [_arched(X(v), 1.2, 3.2, 5.6, 7) for v in (-34.4, -24, -17.6, 12.6, 20.0)]
    _open(W, shapely.box(0, S.low, W.L, 8.2), holes, 1.0, ACCENT, TIMBER if not fine else GLASS, 0)
    if fine:
        for v in doors:
            w, h = (2.7, 4.9) if abs(v + 1.7) > 1 else (3.6, 6.0)
            W.box(X(v) - w / 2, X(v) + w / 2, 0, h - w / 2, -.98, -.9, TIMBER)
            W.box(X(v) - .04, X(v) + .04, 0, h - w / 2, -.9, -.86, IRON)
            W.box(X(v) - w / 2 - .5, X(v) - w / 2, 0, h - w / 2, 0, .16, TRIM)
            W.box(X(v) + w / 2, X(v) + w / 2 + .5, 0, h - w / 2, 0, .16, TRIM)
            W.plate(_ring(X(v), h - w / 2, w / 2, w / 2 + .5, 9), .16, 0, TRIM)
    W.box(0, W.L, 7.8, 8.25, 0, .45, TRIM)
    for a, b in zip(np.linspace(-36, 28.9, 6), np.linspace(-36, 28.9, 6)[1:]):
        _lead(M, S, [(-1.5, a, 8.2), (-1.5, b, 8.2), (6.6, b, 10.4), (6.6, a, 10.4)], PITCHED, 1.0 if fine else 0)
    # flying buttresses, piers that an arch ties to the gallery's wall
    for v, w in ((-27.3, 1.2), (-12.6, 1.2), (-5.4, 1.2), (2.0, 1.2), (9.0, 1.5), (22.9, 1.2)):
        side = shapely.Polygon([(0, S.low), (3.7, S.low), (3.7, 9.0), *[(11.9 - 8.2 * math.cos(t), 8.8 + 5.4 * math.sin(t)) for t in np.linspace(.05, math.pi / 2, 9)], (11.9, 17.6), (10.5, 17.6), (0, 10.2)])
        for s in (-1, 1):
            A = _long(M, S, s, s * v + w, -5.4, 6.5) if s * (v + s * w) > 0 else (Wall(M, S, (-5.4, v + w), (6.5, v + w)) if s > 0 else Wall(M, S, (6.5, v - w), (-5.4, v - w)))
            g = side if s > 0 else shapely.affinity.scale(side, -1, 1, origin=(5.95, 0))
            A.flat(g, 0, ACCENT)
        F = Wall(M, S, (-5.4, v - w), (-5.4, v + w))
        F.box(0, F.L, S.low, 10.2, -.2, 0.02, ACCENT)
        q = [(p[0] - 5.4, p[1]) for p in side.exterior.coords[2:12]]
        for (a, y0), (b, y1) in zip(q, q[1:]):
            quad(M, [(*(z := S.w(p, x))[:1], S.y + y, z[1]) for p, x, y in ((a, v - w, y0), (a, v + w, y0), (b, v + w, y1), (b, v - w, y1))], (0, -1, 0), ACCENT)
        for (a, y0), (b, y1) in (((-5.7, 10.1), (5.1, 17.75)), ((5.1, 17.75), (6.5, 17.8))):
            _lead(M, S, [(a, v - w - .2, y0), (a, v + w + .2, y0), (b, v + w + .2, y1), (b, v - w - .2, y1)])


def _annex(M, S, g, top, fine, dome=0.0, kind=ACCENT, roof=1.2, step=3.6, sill=2.0) -> None:
    """A lower building of its own beside the church: walls of banded stone, round-headed windows, a roof of lead."""
    for W in _walls(M, S, g):
        k = max(1, round(W.L / step)) if W.L > 2.2 else 0
        holes = [_arched(W.L * (i + .5) / k, min(1.15, W.L / k * .45), sill, min(top - 1.2, sill + 2.7), 7) for i in range(k)]
        face = shapely.box(0, S.low, W.L, top)
        if holes:
            _open(W, face, holes, .45, kind, GLASS, .5 if fine else 0)
        else:
            W.plate(face, 0, -.3, kind)
    _band(M, S, g, [(0, top - .5), (.15, top - .4), (.4, top - .05), (.4, top + .12), (0, top + .14)])
    p = [S.w(*q) for q in _loop(g)]
    M.level(p, S.y + top + .1, PITCHED)
    c = g.centroid
    if dome:
        _turn(M, S, c.x, c.y, [(dome + .25, top), (dome + .25, top + .9), (dome, top + 1.1)], 32, TRIM, crease=.3)
        _cap(M, S, c.x, c.y, dome, top + 1.0, dome * .72, 24 if fine else 0, 40 if fine else 14)
        _alem(M, S, c.x, c.y, top + .9 + dome * .72, 2.2)
    elif roof:
        q = _loop(g)
        if len(q) == 4:
            _spire(M, S, q, top + .14, top + roof, c.x, c.y, PITCHED, .3)


def _around(M, S, fine) -> None:
    """What leans on the church: big sloping buttresses of stone on both sides, the apse, the old baptistery, a school, a kitchen and courts, all that the outline holds."""
    taken = [shapely.box(-1.1, HALL[2], HALL[1], HALL[3])]
    for s, u0, u1, v1, y0, y1, v0 in ((1, 36.2, 44.4, 50, 15, 23, 36), (1, 49.7, 57.8, 48.2, 11, 17, 36), (1, 65.1, 74.9, 47.7, 15, 23, 36), (1, 82, 94.3, 47.8, 9, 14, 36),
                                      (-1, 34.6, 48.6, 49.8, 13, 21, 37.5), (-1, 52.6, 66.6, 46.9, 10, 16, 37.5), (-1, 66.9, 76.8, 55, 14, 22, 37.5), (-1, 16, 22.6, 49.8, 10, 14, 37.5)):
        g = shapely.box(u0, min(s * v0, s * v1), u1, max(s * v0, s * v1))
        taken.append(g.buffer(.3, join_style="mitre"))
        for W in _walls(M, S, g):
            out = float(np.array(W.n) @ S.e)
            L = W.L
            if abs(out) < .5:
                far = float(np.array(W.n) @ np.array([-S.e[1], S.e[0]])) * s > 0
                y = y0 if far else y1
                f = shapely.box(0, S.low, L, y)
                k = 2 if L < 11 else 3
                _open(W, f, [_arched(L * (i + .5) / k, 1.5, y0 - 5.0, y0 - 1.8, 7) for i in range(k)] if far else [shapely.Point(-9, 0).buffer(.1)], .8, ACCENT, GLASS, .5 if fine else 0)
                if far:
                    W.box(0, L, y0 - .5, y0, 0, .4, TRIM)
            else:
                W.plate(shapely.Polygon([(0, S.low), (L, S.low), (L, _end_y(W, 1, s, y0, y1)), (0, _end_y(W, 0, s, y0, y1))]), 0, -.4, ACCENT)
        _lead(M, S, [(u0 - .3, s * (v1 + .4), y0), (u1 + .3, s * (v1 + .4), y0), (u1 + .3, s * v0, y1), (u0 - .3, s * v0, y1)], PITCHED, 1.0 if fine else 0)
        if fine:
            for z in np.arange(1.2, y0 - 5.2, 1.5):  # bands of brick in the stone
                with wearing(M, BLANK=(K.BRICK, "#a98473", 0)):
                    _band(M, S, g, [(0, z), (.03, z), (.03, z + .24), (0, z + .25)], BLANK)
    # the apse
    g = shapely.Polygon(_gon(94.6, 0, 6.9)).difference(shapely.box(80, -20, 94.2, 20))
    for W in _walls(M, S, g):
        if float(np.array(W.n) @ S.e) < -.2:
            continue
        L = W.L
        holes = [_arched(L / 2, 2.0, y, y + 4.4, 8) for y in (9.5, 17.5)] if L > 4 else []
        _open(W, shapely.box(0, S.low, L, 25), holes or [shapely.Point(-9, 0).buffer(.1)], .7, BLANK, GLASS, .5 if fine else 0)
        W.box(0, L, 15.6, 16.0, 0, .35, TRIM)
    _band(M, S, g, [(0, 24.5), (.4, 24.9), (.4, 25.1), (0, 25.12)])
    _spire(M, S, _loop(g), 25.1, 28.4, 94.3, 0, PITCHED, .5)
    E = Wall(M, S, (95, HALL[3]), (95, HALL[2]))  # the end wall of the aisles
    m = E.L / 2
    _open(E, shapely.Polygon([(0, S.low), (E.L, S.low), (E.L, 18.6), (m + 15.4, 24.2), (m - 14.2, 24.2), (0, 18.6)]), [_arched(x, 1.9, 13, 17, 8) for x in (5, 9, 13, E.L - 5, E.L - 9, E.L - 13)] + [_arched(x, 1.7, 5, 8.4, 8) for x in (7, 12, E.L - 7, E.L - 12)], .8, BLANK, GLASS, .5 if fine else 0)
    for q in (shapely.box(75, -22.4, 95.3, 22.4), shapely.box(17.4, -22.4, 37, 22.4)):
        M.level([S.w(*p) for p in _loop(q)], S.y + 24.2, PITCHED)
    # the four minarets stand on feet of their own
    feet = [(2.6, -39.7, 3.7), (2.6, 32.6, 3.7), (108.9, -39.3, 3.5), (99.3, 33.1, 3.7)]
    taken += [shapely.box(u - r, v - r, u + r, v + r) for u, v, r in feet]
    # the baptistery, under a dome of its own
    b = shapely.Polygon(_gon(28.1, 53.9, 7.95))
    taken.append(b)
    _annex(M, S, b, 9.6, fine, 7.0, step=3.4, sill=5.2)
    left = shapely.Polygon(SOPHIA).buffer(0).difference(shapely.union_all(taken).buffer(.05, join_style="mitre")).buffer(-.4, join_style="mitre").buffer(.4, join_style="mitre")
    for g in shapely.get_parts(left):
        if g.area < 12:
            continue
        g = shapely.Polygon(g.exterior).simplify(.35)
        c = g.centroid
        high = 7.4 if c.x > 90 else 5.2 if c.x < 2 else 6.0
        _annex(M, S, g, high, fine, 0, ACCENT if c.y < 0 or c.x > 90 else BLANK, 1.4, 4.2, 1.5)
        x0, y0, x1, y1 = g.bounds
        for x in np.arange(x0 + 5, x1 - 3, 9.0):  # small domes along the larger of them, where there is room
            for y in np.arange(y0 + 5, y1 - 3, 9.0):
                if g.buffer(-3.9).contains(shapely.Point(x, y)):
                    _turn(M, S, x, y, [(3.5, high), (3.5, high + .5), (3.3, high + .6)], 24, TRIM, crease=.3)
                    _cap(M, S, x, y, 3.3, high + .55, 2.1, 12 if fine else 0, 24 if fine else 10)


def _end_y(W, last, s, y0, y1):
    """How high a buttress is at the first or the last corner of one of its flanks."""
    return y1 if abs((W.q if last else W.p)[1]) < abs((W.p if last else W.q)[1]) else y0


def _sophia(M, S, fine) -> None:
    _great_dome(M, S, fine)
    for s in (-1, 1):
        _flank(M, S, s, fine)
        _end(M, S, s, fine)
    _west(M, S, fine)
    _around(M, S, fine)
    for v in (-39.7, 32.6):
        _minaret(M, S, 2.6, v, 3.7, 14.0, 2.45, 44.5, 53.0, 64.0, TRIM, 24, fine)
    _minaret(M, S, 108.9, -39.3, 3.5, 12.0, 1.75, 42.5, 49.5, 59.5, TRIM, 16, fine)
    with wearing(M, BLANK=(K.BRICK, "#9c6650", 0)):
        _minaret(M, S, 99.3, 33.1, 3.7, 17.0, 2.0, 44.5, 51.5, 62.0, BLANK, 12, fine)


# ------------------------------------------------------------------------------------------------ the Golden Temple

FLOOR, SILL, EAVE = .9, 4.9, 8.9  # the platform; where marble ends and gold begins; the great eave


def _cusps(x, w, y0, y1, n=5):
    """An opening whose head is a row of small round bites, risen to a point."""
    h = w / 2
    s = y1 - h * 1.05
    c = [(x + h * .80 * math.cos(t), s + h * .80 * math.sin(t)) for t in np.linspace(.12, math.pi - .12, n)]
    r = h * .30
    body = shapely.Polygon([(x - h, y0), (x + h, y0), (x + h, s), *[(x + h * .84 * math.cos(t), s + h * .9 * math.sin(t)) for t in np.linspace(.05, math.pi - .05, 13)], (x - h, s)])
    return shapely.union_all([body, *[shapely.Point(p).buffer(r, quad_segs=3) for p in c], shapely.Polygon([(x - h * .3, s + h * .85), (x + h * .3, s + h * .85), (x, y1)])]).intersection(shapely.box(x - h, y0, x + h, y1 + 1))


def _frame(W, g, w, out, kind) -> None:
    W.plate(g.difference(g.buffer(-w, join_style="mitre")), out, 0, kind)


def _fluted(M, S, u, v, r, y, h, n=16, fine=True, tip=1.0) -> None:
    """A gilded dome ribbed like a melon on a ring of petals, with a lotus and a tall finial."""
    q = [(.88, 0), (.97, .10), (1.02, .22), (1.0, .38), (.90, .56), (.72, .73), (.48, .87), (.25, .96), (.10, 1.0)]
    m = n * 4 if fine else n
    _turn(M, S, u, v, [(r * 1.06, y - r * .12), (r * 1.10, y - r * .05), (r * .92, y + r * .05)], m, GILT, crease=.5)
    _turn(M, S, u, v, [(r * a, y + h * b) for a, b in q], m, GILT, crease=1.4, lobes=n, depth=.07 if fine else 0)
    if fine:
        for k in range(n):  # the petals at its foot
            t = (k + .5) * math.tau / n
            W = _side(M, S, u, v, r * 1.0, t, r * .42)
            c = W.L / 2
            quad(M, [W.P(c - r * .17, y - r * .02, r * .06), W.P(c + r * .17, y - r * .02, r * .06), W.P(c + r * .10, y + r * .16, r * .12), W.P(c, y + r * .26, r * .10), W.P(c - r * .10, y + r * .16, r * .12)], W.face, SHEET)
    t, z = y + h, tip * r
    _turn(M, S, u, v, [(r * .42, t - h * .10), (r * .34, t + z * .02), (r * .12, t + z * .08), (r * .10, t + z * .16), (r * .26, t + z * .24), (r * .24, t + z * .32), (r * .07, t + z * .42), (r * .07, t + z * .50), (r * .18, t + z * .57), (r * .05, t + z * .68), (r * .10, t + z * .75), (.012, t + z * 1.05)],
          16 if fine else 6, GILT, crease=1.4)


def _urn(M, S, u, v, y, h, fine=True) -> None:
    """One of the small bulbs that stand in a row on every edge."""
    q = [(.10, 0), (.20, .06), (.12, .14), (.28, .30), (.30, .42), (.18, .56), (.07, .64), (.10, .70), (.02, 1.0)]
    _turn(M, S, u, v, [(h * a, y + h * b) for a, b in (q if fine else q[1:8:2] + q[-1:])], 8 if fine else 4, GILT, crease=1.4)


def _kiosk(M, S, u, v, a, y, h, fine, turn=0.0, foot=GILT) -> None:
    """An open pavilion with three small arches to a side, an eave and a fluted dome, four little ones round it."""
    c, s = math.cos(turn), math.sin(turn)
    at = lambda x, z: (u + x * c - z * s, v + x * s + z * c)
    g = shapely.Polygon([at(*p) for p in ((-a, -a), (a, -a), (a, a), (-a, a))])
    _solid(M, S, g, y - .05, y + h * .12, foot)
    for W in _walls(M, S, g):
        n = 3 if a > .7 and fine else 1
        holes = [_arched(W.L * (i + .5) / n, W.L / n * .74, y + h * .12, y + h * .80, 6) for i in range(n)]
        solid = shapely.box(0, y + h * .1, W.L, y + h).difference(shapely.union_all(holes))
        W.plate(solid, 0, -.12, GILT)
        _back(W, solid.intersection(shapely.box(.12, y, W.L - .12, y + h)), -.12, GILT)
        if fine:
            W.box(0, W.L, y + h * .12, y + h * .30, -.10, -.04, GILT)
    M.level([S.w(*p) for p in _loop(g)], S.y + y + h * .97, SHEET, up=False)
    _band(M, S, g, [(-.02, y + h * .92), (a * .42, y + h * .86), (a * .42, y + h * .92), (0, y + h * 1.06), (-a * .5, y + h * 1.10)], GILT)
    M.level([S.w(*p) for p in _loop(g)], S.y + y + h * 1.05, GILT)
    _fluted(M, S, u, v, a * .86, y + h * 1.14, a * 1.12, 12, fine, 1.25)
    if a > .7:
        for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            _urn(M, S, *at(x * a * 1.05, z * a * 1.05), y + h * 1.03, a * .85, fine)


def _gilt_wall(W, fine) -> None:
    """The upper storey: sheets of copper beaten into frames and flowers, all gilt, with a window or a niche in every bay."""
    L, M = W.L, W.M
    y0, y1 = SILL + .35, EAVE - .35
    n = max(1, round(L / 1.95))
    n += (n + 1) % 2
    w = L / n
    holes = []
    for i in range(n):
        x = w * (i + .5)
        if n > 3 and i in (1, n - 2) or n <= 3 and i == n // 2:
            holes.append(_arched(x, .78, y0 + .75, y0 + 2.15, 7))
    niches = [_cusps(w * (i + .5), w * .62, y0 + .55, y0 + 2.45) for i in range(n) if not any(h.contains(shapely.Point(w * (i + .5), y0 + 1.2)) for h in holes)]
    _open(W, shapely.box(0, SILL, L, EAVE + .2), holes, .4, GILT, GLASS, .26 if fine else 0, 0, GILT)
    W.box(0, L, SILL - .12, SILL + .12, 0, .16, GILT)
    if not fine:
        for g in niches:
            W.flat(g, .02, SHEET)
        return
    for g in niches:
        W.flat(g, .02, SHEET)
        W.plate(g.buffer(.12, join_style="mitre").difference(g), .12, 0, GILT)
        x = g.centroid.x
        W.box(x - w * .29, x + w * .29, y0 + .55, y0 + .72, 0, .1, GILT)
        g = _cusps(x, w * .36, y0 + .8, y0 + 1.95, 3)  # a smaller arch within, with a flower in it
        W.plate(g.difference(g.buffer(-.05, join_style="mitre")), .07, .02, GILT)
        W.plate(shapely.union_all([shapely.Point(x + .075 * math.cos(t), y0 + 1.42 + .075 * math.sin(t)).buffer(.045, quad_segs=2) for t in np.arange(6) * math.pi / 3] + [shapely.box(x - .015, y0 + .84, x + .015, y0 + 1.36)]), .06, .02, GILT)
    for h in holes:
        x0, a, x1, b = h.bounds
        W.plate(_arched((x0 + x1) / 2, x1 - x0 + .26, a - .1, b + .15, 7).difference(h), .13, 0, GILT)
        W.box(x0 - .22, x1 + .22, b + .42, b + .62, 0, .42, GILT, top=.16)  # its own small eave
        W.box(x0 - .15, x1 + .15, a - .28, a - .08, 0, .22, GILT)
    for i in range(n + 1):  # the pilasters between bays
        x = min(max(w * i, .1), L - .1)
        W.box(x - .1, x + .1, y0, y1, 0, .13, GILT)
        for y in (y0 + .15, y0 + 1.35, y1 - .4):
            W.box(x - .14, x + .14, y, y + .16, 0, .19, GILT)
    for i in range(n):
        g = shapely.box(w * i + .2, y0 + .05, w * (i + 1) - .2, y0 + .42)
        _frame(W, g, .06, .06, GILT)
        W.plate(shapely.union_all([shapely.Point(w * (i + .5) + e, y0 + .235).buffer(.085, quad_segs=2) for e in (-.42, -.21, 0, .21, .42) if abs(e) < w / 2 - .3]), .05, 0, GILT)
        g = shapely.box(w * i + .2, y0 + 2.72, w * (i + 1) - .2, y1 + .02)
        _frame(W, g, .05, .06, GILT)
    W.box(0, L, y0 + 2.55, y0 + 2.66, 0, .1, GILT)


def _marble_wall(W, fine, door) -> None:
    """The ground storey: white marble in panels, each with a thin line of colour round it and a spray of flowers let in."""
    L, M = W.L, W.M
    face = shapely.box(0, FLOOR - .1, L, SILL)
    way = [_cusps(L / 2, door, FLOOR, FLOOR + door * 1.35)] if door else []
    if way:
        _open(W, face, way, 1.0, BLANK, SHEET)
        x0, _, x1, y1 = way[0].bounds
        W.flat(_cusps(L / 2, door * .62, FLOOR, FLOOR + door * 1.0), -.97, IRON)
        with wearing(M, TRIM=(K.GOLD, GOLD, 0)) if fine else wearing(M):
            W.plate(way[0].buffer(.14, join_style="mitre").difference(way[0]).intersection(shapely.box(0, FLOOR, L, 9)), .08, 0, TRIM)
            _frame(W, shapely.box(x0 - .32, FLOOR - .5, x1 + .32, y1 + .3).intersection(shapely.box(0, FLOOR - .5, L, SILL)), .12, .1, TRIM)
    else:
        W.plate(face, 0, -.3, BLANK)
    W.box(0, L, FLOOR, FLOOR + .28, 0, .12, TRIM)
    W.box(0, L, SILL - .42, SILL - .3, 0, .08, TRIM)
    if not fine:
        return
    lines = [(K.STONE, "#6f8574", 5.1), (K.STONE, "#ad7462", 5.1), (K.STONE, "#c2a566", 5.1), (K.STONE, "#7c808c", 5.1)]
    spare = (L - (door + 1.0 if door else 0)) / (2 if door else 1)
    for a in ([0, L - spare] if door else [0]):
        n = max(1, round(spare / 1.25))
        w = spare / n
        for i in range(n):
            for j, (b, t) in enumerate(((FLOOR + .42, FLOOR + 1.62), (FLOOR + 1.76, SILL - .55))):
                g = shapely.box(a + w * i + .1, b, a + w * (i + 1) - .1, t)
                if g.bounds[2] - g.bounds[0] < .4:
                    continue
                _frame(W, g, .05, .035, TRIM)
                q, x, h = g.buffer(-.13, join_style="mitre"), g.centroid.x, t - b
                with wearing(M, IRON=lines[(i + j) % 2]):
                    W.flat(q.difference(q.buffer(-.022, join_style="mitre")), .012, IRON)
                with wearing(M, IRON=lines[0]):
                    W.flat(shapely.union_all([shapely.box(x - .012, b + .25, x + .012, t - .35)] + [shapely.affinity.rotate(shapely.box(x - .01, y, x + .01, y + .22), e * 48, origin=(x, y)) for y in (b + h * .3, b + h * .48) for e in (-1, 1)]), .014, IRON)
                for k, (dx, y) in enumerate(((0, t - .33), (.17, b + h * .3 + .16), (-.17, b + h * .3 + .16), (.17, b + h * .48 + .16), (-.17, b + h * .48 + .16))):
                    with wearing(M, IRON=lines[1 + (k + i) % 3]):
                        W.flat(shapely.Point(x + dx, y).buffer(.045 if k else .065, quad_segs=2), .016, IRON)


def _bay(M, S, u, v, t, fine) -> None:
    """A balcony window that hangs from the gold on a carved stem, under a small ribbed roof."""
    c, s = math.cos(t), math.sin(t)
    at = lambda x, z: (u + x * c - z * s, v + x * s + z * c)
    plan = [at(-.3, -1.15), at(.55, -1.15), at(1.0, -.6), at(1.0, .6), at(.55, 1.15), at(-.3, 1.15)]
    for W in _walls(M, S, plan):
        if float(np.array(W.n) @ (np.array(S.w(*at(1, 0))) - np.array(S.w(u, v)))) < -.5:
            continue
        hole = _arched(W.L / 2, min(.62, W.L * .55), SILL + 1.05, SILL + 2.35, 6)
        _open(W, shapely.box(0, SILL + .45, W.L, SILL + 2.9), [hole], .25, GILT, GLASS)
        if fine:
            W.plate(hole.buffer(.08, join_style="mitre").difference(hole), .06, 0, GILT)
            _frame(W, shapely.box(.06, SILL + .5, W.L - .06, SILL + .92), .05, .05, GILT)
    _frustum(M, S, plan, SILL + .46, [at(-.3 + (x + .3) * .3, z * .25) for x, z in ((-.3, -1.15), (.55, -1.15), (1.0, -.6), (1.0, .6), (.55, 1.15), (-.3, 1.15))], SILL - .55, GILT)
    _band(M, S, plan, [(0, SILL + 2.75), (.32, SILL + 2.6), (.32, SILL + 2.7), (0, SILL + 2.98)], GILT)
    _spire(M, S, plan, SILL + 2.95, SILL + 3.5, *at(.2, 0), GILT)


def _lamp(M, S, u, v, fine) -> None:
    """A lantern of gilt copper with a dome of its own, on a fat baluster of marble."""
    _turn(M, S, u, v, [(.42, FLOOR - 1.6), (.42, FLOOR + .15), (.28, FLOOR + .3), (.24, FLOOR + .5), (.36, FLOOR + .8), (.36, FLOOR + .95), (.26, FLOOR + 1.1), (.3, FLOOR + 1.3), (.5, FLOOR + 1.42)], 12 if fine else 6, TRIM, crease=.5)
    _kiosk(M, S, u, v, .42, FLOOR + 1.45, 1.05, fine)


def _rail(M, S, p, q, fine) -> None:
    """A rail of gilt tubes."""
    W = Wall(M, S, p, q)
    n = max(1, round(W.L / 1.5))
    for y in (.95, .5) if fine else (.95,):
        W.box(0, W.L, FLOOR + y - .035, FLOOR + y + .035, -.035, .035, GILT)
        quad(M, [W.P(0, FLOOR + y - .035, -.035), W.P(W.L, FLOOR + y - .035, -.035), W.P(W.L, FLOOR + y + .035, -.035), W.P(0, FLOOR + y + .035, -.035)], tuple(-np.array(W.face)), GILT)
    if fine:
        for i in range(n + 1):
            c = W.P(W.L * i / n, 0)[::2]
            o.lathe(M, c, [(.05, S.y + FLOOR), (.05, S.y + FLOOR + 1.05), (.085, S.y + FLOOR + 1.12), (.05, S.y + FLOOR + 1.2), (0, S.y + FLOOR + 1.24)], 6, GILT, crease=1.2)
        for i in range(n * 5):
            if i % 5:
                x = W.L * i / (5 * n)
                M.box(W.P(x, 0)[::2], W.d, (.014, .014), S.y + FLOOR + .1, S.y + FLOOR + .92, GILT)


def _amritsar(M, S, fine) -> None:
    # the platform in the water, and the causeway
    _solid(M, S, QUAY, S.low - .8, FLOOR, TRIM, LEVEL)
    _band(M, S, QUAY, [(0, FLOOR - .3), (.14, FLOOR - .24), (.14, FLOOR - .05), (0, FLOOR - .03)])
    for i in range(5):
        _solid(M, S, shapely.box(-58.6 + 11.3 * i, -3.2, -47.3 + 11.3 * i, 3.2), S.low - .8, FLOOR - .02, TRIM, LEVEL)
    if fine:  # its paving, with dark lines
        with wearing(M, IRON=(K.STONE, "#6b5a50", 5.1)):
            for d in (.55, 2.9):
                g = shapely.Polygon(QUAY).buffer(-d, join_style="mitre")
                p = _loop(g)
                r = _loop(shapely.Polygon(QUAY).buffer(-d - .16, join_style="mitre"))
                for i in range(len(p)):
                    j = (i + 1) % len(p)
                    quad(M, [(*(w := S.w(*q))[:1], S.y + FLOOR + .02, w[1]) for q in (p[i], p[j], r[j], r[i])], (0, 1, 0), IRON)
    q = _loop(shapely.Polygon(QUAY).buffer(-.3, join_style="mitre"))
    for a, b in zip(q, q[1:] + q[:1]):
        if abs(a[0] - b[0]) < .1 and a[0] < 0:  # the way in stays open
            for s in (-1, 1):
                p = sorted(((a[0], s * 3.1), (a[0], s * 10.3)), key=lambda c: c[1])
                _rail(M, S, *p, fine)
        else:
            _rail(M, S, a, b, fine)
    for u, v in q:
        _lamp(M, S, u, v, fine)
    for s in (-1, 1):
        for i in range(5):
            _rail(M, S, *((-58.4 + 11.18 * k, s * 2.95) for k in ((i, i + 1) if s > 0 else (i + 1, i))), fine)
        for i in range(8):
            _lamp(M, S, -56 + 7.4 * i, s * 2.95, fine)
    for v in (-1.05, 1.05) if fine else ():
        for i in range(4):
            _rail(M, S, (-58 + 13.4 * i, v), (-58 + 13.4 * (i + 1), v), fine)
    # the house
    for W in _walls(M, S, HOUSE):
        front = W.L > 13
        _marble_wall(W, fine, 2.6 if front else 0 if W.L > 5 else 2.2)
        _gilt_wall(W, fine)
    M.level([S.w(*p) for p in _loop(HOUSE)], S.y + EAVE + .6, GILT)
    _band(M, S, HOUSE, [(0, EAVE - .55), (.12, EAVE - .5), (.12, EAVE - .3), (.35, EAVE - .1)], GILT)
    _band(M, S, HOUSE, [(.0, EAVE + .02), (1.35, EAVE - .22), (1.35, EAVE - .13), (0, EAVE + .55)], GILT)
    _band(M, S, HOUSE, [(1.32, EAVE - .23), (0, EAVE + .01)], SHEET)
    if fine:
        for W in _walls(M, S, HOUSE):  # the brackets under the eave
            n = round(W.L / .62)
            for i in range(n):
                x = W.L * (i + .5) / n
                for s in (-1, 1):
                    quad(M, [W.P(x + s * .05, EAVE - .5, .1), W.P(x + s * .05, EAVE - .2, .95), W.P(x + s * .05, EAVE - .02, .95), W.P(x + s * .05, EAVE - .02, .1)], (W.d[0] * s, 0, W.d[1] * s), GILT)
                quad(M, [W.P(x - .05, EAVE - .5, .1), W.P(x + .05, EAVE - .5, .1), W.P(x + .05, EAVE - .2, .95), W.P(x - .05, EAVE - .2, .95)], (W.face[0], -1, W.face[2]), GILT)
    # the attic: a parapet in two rows of panels with bulbs on it, and higher blocks at the corners under kiosks
    base, top = EAVE + .4, 10.75
    for W in _walls(M, S, HOUSE):
        L = W.L
        W.plate(shapely.box(0, base, L, top), 0, -.35, GILT)
        _back(W, shapely.box(.3, base, L - .3, top), -.35, GILT)
        W.box(0, L, base + .55, base + .66, 0, .08, GILT)
        W.box(-.05, L + .05, top - .14, top, -.4, .12, GILT)
        k = max(1, round(L / .95))
        if fine:
            for i in range(k):
                _frame(W, shapely.box(L * i / k + .08, base + .74, L * (i + 1) / k - .08, top - .22), .05, .05, GILT)
                W.plate(shapely.Point(L * (i + .5) / k, base + 1.08).buffer(.12, quad_segs=2), .05, 0, GILT)
        for i in range(k):
            c = W.P(L * (i + .5) / k, 0, -.14)
            w = np.array(c)[[0, 2]] - S.c
            _urn(M, S, float(w @ S.e), float(w @ np.array([-S.e[1], S.e[0]])), top - .02, .72, fine)
    deck = _loop(shapely.Polygon(HOUSE).buffer(-.3, join_style="mitre"))
    M.level([S.w(*p) for p in deck], S.y + base + .3, GILT)
    for u, v in ((3.05, -5.6), (3.05, 5.6), (16.4, -5.6), (16.4, 5.6)):
        g = shapely.box(u - 1.4, v - 1.4, u + 1.4, v + 1.4)
        _solid(M, S, g, base + .1, 11.35, GILT)
        _band(M, S, g, [(0, 11.1), (.12, 11.15), (.12, 11.38), (-.2, 11.42)], GILT)
        if fine:
            for W in _walls(M, S, g):
                for y0, y1 in ((base + .74, top - .2),):
                    _frame(W, shapely.box(.12, y0, W.L - .12, y1), .06, .05, GILT)
        _kiosk(M, S, u, v, 1.02, 11.38, 1.75, fine)
    # the pavilion in the middle, its four fronts arched like a bamboo hut's, and the low dome on it
    u, v, a = 9.7, 0, 3.25
    g = shapely.box(u - a, v - a, u + a, v + a)
    for W in _walls(M, S, g):
        L = W.L
        bow = [(L * t, 12.25 + 1.15 * math.sin(math.pi * t) ** .8) for t in np.linspace(0, 1, 15)]
        face = shapely.Polygon([(0, base), (L, base), *bow[::-1]])
        _open(W, face, [_arched(L * (i + .5) / 5, .72, base + 1.35, base + 2.65, 7) for i in range(5)], .4, GILT, SHEET)
        for (x0, y0), (x1, y1) in zip(bow, bow[1:]):  # its bent eave
            for f, e in ((0, (0, 1, 0)), (-.1, (0, -1, 0))):
                quad(M, [W.P(x0, y0 + f, -.6), W.P(x1, y1 + f, -.6), W.P(x1, y1 + f - .2, .6), W.P(x0, y0 + f - .2, .6)], e, GILT)
            quad(M, [W.P(x0, y0 - .3, .6), W.P(x1, y1 - .3, .6), W.P(x1, y1 - .2, .6), W.P(x0, y0 - .2, .6)], W.face, GILT)
        for i in range(5):
            c = W.P(L * (i + .5) / 5, 0, .25)
            w = np.array(c)[[0, 2]] - S.c
            _urn(M, S, float(w @ S.e), float(w @ np.array([-S.e[1], S.e[0]])), float(np.interp(L * (i + .5) / 5, *zip(*bow))) - .12, .62, fine)
    M.level([S.w(*p) for p in _loop(g)], S.y + 12.3, GILT)
    for x in (-1, 1):
        for z in (-1, 1):
            _turn(M, S, u + x * a, v + z * a, [(.42, base), (.42, 12.5), (.5, 12.55), (.5, 12.7)], 12, GILT, crease=.4)
            _fluted(M, S, u + x * a, v + z * a, .56, 12.8, .72, 10, fine, 1.5)
    _turn(M, S, u, v, [(3.05, 12.2), (3.05, 13.45), (3.2, 13.5)], 48 if fine else 16, GILT, crease=.4)
    _fluted(M, S, u, v, 3.0, 13.75, 2.3, 26, fine, .85)
    # balconies that hang on the long sides and at the back
    for x, z, t in ((9.7, 6.95, math.pi / 2), (9.7, -6.95, -math.pi / 2), (22.3, 0, 0)):
        _bay(M, S, x, z, t, fine)


def raise_(M, S, fine: bool) -> None:
    n = S.style["name"]
    (_basil if n.startswith("Saint") else _sophia if n.startswith("Hagia") else _amritsar)(M, S, fine)

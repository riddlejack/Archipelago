"""Three buildings of London: Nelson's Column with its four lions, the National Gallery behind it, a long pale front with a portico up on a terrace, and
Buckingham Palace, whose east front is of 1913. Plans are the map's outlines, heights the known ones or read off photographs."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, _slope, quad, wearing
from ..gothic import Wall as _Wall

ROWS = [
    dict(name="Nelson's Column", at=(51.50776, -0.12793), front=(51.507683165, -0.127898288), way=-15.0),
    dict(name="National Gallery", at=(51.50903, -0.12853), front=(51.508586620, -0.128278381), way=-14.84),
    dict(name="Buckingham Palace", at=(51.50137, -0.14194), front=(51.501363848, -0.141759777), way=-123.45),
]

GALLERY = [(12.9, -70.9), (12.9, -56.6), (7.7, -56.6), (7.7, -47.1), (9.5, -47.1), (9.5, -38.1), (6.3, -38.1), (6.3, -25.7), (9.6, -25.7), (9.6, -16.6), (7.1, -16.6), (7.1, -10.4), (-.9, -10.4),
           (-.9, 10.4), (7.1, 10.4), (7.1, 16.6), (9.6, 16.6), (9.6, 25.7), (6.3, 25.7), (6.3, 38.1), (9.5, 38.1), (9.5, 47.1), (7.7, 47.1), (7.7, 56.6), (13.2, 56.6), (13.2, 71),
           (29.8, 71), (29.8, 63.3), (71.4, 63.5), (73.2, 61.4), (73.3, 7.8), (82.9, 7.8), (83, -8.7), (84.6, -8.7), (84.7, -16.8), (86.4, -16.8), (86.4, -22.8), (88, -22.8), (88, -27.4),
           (86.2, -27.4), (86.2, -34.2), (90, -34.2), (90, -35.2), (116.1, -35.2), (116.1, -79.6), (76.6, -79.6), (76.6, -69.2), (73.4, -69.2), (73.4, -71.8), (56.7, -71.8), (56.7, -68.1),
          (29.2, -68.1), (29.2, -70.9)]

# the palace: its front range by hand, the rest as the map has it: (height, outline)
FRONT = [(23.2, -53.85), (.9, -53.85), (.9, -40.4), (2.4, -40.4), (2.4, -9.4), (0, -9.4), (0, 9.4), (2.4, 9.4), (2.4, 40.4), (.9, 40.4), (.9, 53.85), (23.2, 53.85), (23.2, 40.7), (16.4, 40.7), (16.4, 10.2),
         (19.3, 10.2), (19.3, -8.8), (16.4, -8.8), (16.4, -39.8), (23.2, -39.8)]
REST = [
    (11, [(122.9, -108.7), (87.6, -109.1), (87.8, -95.2), (106.3, -95.4), (106.2, -91.6), (91.3, -91.7), (91.2, -84.5), (117.8, -84.5), (117.5, -100.8), (122.9, -100.8)]),
    (6, [(87.6, -101.9), (73.3, -101.8), (73.4, -82.9), (87.4, -82.9), (87.5, -84.5), (91.2, -84.5), (91.3, -91.7), (106.2, -91.6), (106.3, -95.4), (87.8, -95.2)]),
    (21, [(87.5, -84.5), (87.7, -63.9), (124.0, -63.7), (124.5, -84.2)]),
    (11, [(142.7, -52.4), (142.7, -65.1), (124.5, -65.4), (124.7, -52.4)]),
    (6, [(43.2, -36.8), (43.1, -39.5), (16.4, -39.9), (16.4, -37.1)]),
    (21, [(110.1, 21.8), (101.0, 21.8), (101.3, 8.2), (88.3, 8.3), (88.5, 21.6), (85.4, 21.5), (85.4, 28.4), (122.3, 28.6), (122.3, 21.8), (121.0, 22.0), (120.4, -6.2), (120.5, -19.8),
          (122.3, -19.7), (122.3, -26.6),
          (85.3, -26.6), (85.3, -20.7), (88.2, -20.6), (88.3, -7.8), (89.6, -7.8), (89.4, -20.6), (110.5, -20.3)]),
    (17.5, [(88.3, -7.8), (88.3, 8.3), (101.3, 8.2), (101.0, 21.8), (110.1, 21.8), (110.5, -20.3), (89.4, -20.6), (89.6, -7.8)]),
    (6, [(85.9, -26.7), (92.1, -26.4), (92.1, -39.5), (65.4, -39.3), (65.4, -36.9), (86.0, -37.0)]),
    (6, [(72.9, -52.9), (73.3, -61.2), (58.7, -61.2), (58.9, -65.7), (50.0, -66.0), (49.9, -61.2), (35.5, -61.2), (35.5, -70.2), (36.8, -70.2), (36.8, -83.4), (35.5, -83.4), (35.4, -92.9),
          (33.0, -92.9), (33.0, -94.5),
         (27.6, -94.5), (27.6, -93.0), (23.0, -93.0), (23.1, -75.8), (22.0, -75.8), (22.0, -67.8), (23.1, -67.8), (23.2, -53.8), (24.7, -53.9), (24.7, -51.3), (36.3, -51.3), (36.5, -52.6),
          (52.3, -52.6), (52.3, -47.9), (57.3, -48.0), (57.2, -52.9)]),
    (16.5, [(24.7, -51.3), (24.6, -39.9), (43.1, -39.5), (43.1, -35.7), (65.3, -35.5), (65.4, -39.3), (92.1, -39.5), (92.1, -26.4), (119.1, -26.6), (119.2, -46.1), (123.1, -46.0), (122.7, -52.4),
          (117.5, -52.3), (117.5, -63.8),
            (87.7, -63.9), (87.4, -82.9), (72.2, -82.9), (72.2, -70.9), (73.3, -70.9), (72.9, -47.8), (36.4, -48.1), (36.3, -51.3)]),
    (6, [(128.8, -115.8), (135.8, -115.8), (135.3, -102.7), (122.8, -102.8), (122.9, -100.8), (117.5, -100.8), (117.8, -84.5), (124.5, -84.2), (124.0, -63.7), (117.5, -63.8), (117.5, -52.3),
          (124.7, -52.4), (124.5, -65.4), (138.3, -65.1),
         (138.3, -71.5), (142.7, -71.6), (142.4, -92.1), (144.5, -92.1), (144.6, -123.1), (128.7, -123.1)]),
    (6, [(43.3, 36.8), (16.5, 36.8), (16.4, 40.8), (43.2, 40.8)]),
    (16.5, [(119.8, 28.5), (93.2, 28.2), (93.4, 41.3), (65.7, 40.9), (65.6, 36.6), (58.7, 36.6), (58.7, 35.1), (51.6, 35.1), (51.6, 36.7), (43.3, 36.8), (43.2, 40.8), (24.8, 40.8), (24.5, 52.2),
          (70.8, 52.0), (70.8, 54.5), (122.5, 54.4), (122.5, 47.7), (119.4, 47.6)]),
    (6, [(112.9, 54.5), (113.0, 67.9), (143.2, 67.8), (143.4, 54.4)]),
    (6, [(93.2, 28.2), (86.1, 28.3), (86.1, 36.8), (65.6, 36.6), (65.7, 40.9), (93.4, 41.3)]),
    (6, [(31.0, 92.7), (31.1, 87.1), (27.2, 87.1), (27.2, 75.5), (28.1, 75.5), (28.1, 73.6), (27.2, 73.6), (27.1, 71.0), (28.2, 71.0), (28.1, 69.3), (27.1, 69.3), (27.0, 55.2), (40.1, 54.6),
          (40.1, 55.2), (66.2, 55.1), (66.2, 52.0), (24.5, 52.2),
         (24.5, 53.9), (23.2, 53.9), (23.2, 69.0), (22.1, 69.0), (22.1, 76.4), (23.0, 76.4), (23.3, 92.7)]),
]
C = 8.4  # from the edge of the column's platform to its middle
ARMS = [(-8.4, -6.4), (-12.7, -10.5), (-10.5, -12.7), (-6.4, -8.4), (6.4, -8.4), (10.5, -12.7), (12.7, -10.5), (8.4, -6.4), (8.4, 6.4), (12.7, 10.5), (10.5, 12.7), (6.4, 8.4), (-6.4, 8.4), (-10.5, 12.7), (-12.7, 10.5), (-8.4, 6.4)]

STONE, GRANITE, BRONZE, BATH = "#d8d0c1", "#b3ada2", "#2f302d", "#d5c8ae"
BOARD = "#aca291"  # the gallery's upper windows are filled in


def ground(name: str) -> list:
    if name.startswith("Nelson"):
        return [(C + u, v) for u, v in ARMS]
    if name.startswith("National"):
        k = GALLERY.index((7.1, -10.4))  # with the steps to each side of the portico
        return GALLERY[:k] + [(7.1, -15.4), (-.2, -15.4), (-.2, -10.8), (-1.3, -10.8), (-1.3, 10.8), (-.2, 10.8), (-.2, 15.4), (7.1, 15.4)] + GALLERY[k + 4:]
    out = shapely.union_all([shapely.Polygon(q).buffer(.4) for q in [FRONT, *(q for _, q in REST)]]).buffer(-.35)
    return [(round(u, 1), round(v, 1)) for u, v in max(getattr(out, "geoms", [out]), key=lambda g: g.area).exterior.simplify(.3).coords[:-1]]


def wear(name: str) -> dict:
    w = {BLANK: (K.STONE, STONE, .9), TRIM: (K.STONE, "#ddd6c8", 5.1), GLASS: (K.PANE, "#3d484f", 0), PITCHED: (K.SLATE, "#5d636b", 0), LEVEL: (K.METAL, "#8f8e88", 0), SHEET: (K.METAL, "#17181a", 0),
         TIMBER: (K.WOOD, "#e6e3da", 0), IRON: (K.METAL, "#24262a", 0), GILT: (K.GOLD, "#c9992f", 0)}
    if name.startswith("Nelson"):
        w |= {BLANK: (K.STONE, GRANITE, 1.2), TRIM: (K.STONE, "#bab4a8", 5.1), LEVEL: (K.STONE, "#a9a398", .9), IRON: (K.METAL, BRONZE, 0)}
    if name.startswith("Buck"):
        w |= {BLANK: (K.STONE, "#dbd1c2", .8), TRIM: (K.STONE, "#ded5c7", 5.1), GLASS: (K.PANE, "#5a6e7a", 0)}
    return w


# ------------------------------------------------------------------------------------------------ tools of all three

class Wall(_Wall):
    """A wall with rows of windows: where an outline has many holes in a line its triangles leave slivers open, so it is laid in pieces that have none."""

    breaks = ()  # where along it a wall is cut besides, so that what a sill sheds on the stones under it ends where the sill does

    def flat(self, g, z, kind):
        for q in shapely.get_parts(g):
            if q.geom_type == "Polygon" and (q.interiors or self.breaks and kind == BLANK):
                x0, y0, x1, y1 = q.bounds
                xs = [x0, *sorted({b for b in self.breaks if x0 + .05 < b < x1 - .05} or {round(sum(r.bounds[::2]) / 2, 2) for r in q.interiors}), x1]
                for a, b in zip(xs, xs[1:]):
                    super().flat(q.intersection(shapely.box(a, y0, b, y1)), z, kind)
            else:
                super().flat(q, z, kind)

    def plate(self, g, z, back, kind=BLANK):
        self.flat(g, z, kind)
        for q in shapely.get_parts(g):
            if q.geom_type != "Polygon" or q.area < 1e-4:
                continue
            q = shapely.geometry.polygon.orient(q, 1.0)
            for ring in (q.exterior, *q.interiors):
                c = np.asarray(ring.coords).tolist()
                for (x0, y0), (x1, y1) in zip(c, c[1:]):
                    if abs(y1 - y0) < 1e-9:  # (soot.py loses a triangle that has a corner at the very height of a ledge)
                        y0 = y1 = y0 + math.copysign(.005, x1 - x0) * (1 if ring is not q.exterior else 0)
                    quad(self.M, [self.P(x0, y0, z), self.P(x1, y1, z), self.P(x1, y1, back), self.P(x0, y0, back)], (self.d[0] * (y1 - y0), x0 - x1, self.d[1] * (y1 - y0)), kind)
        if kind == BLANK:
            self.plates.append((g, z))

    def box(self, x0, x1, y0, y1, z0, z1, kind=BLANK, top=None):
        n = max(1, math.ceil((x1 - x0) / REACH))
        for i in range(n):
            super().box(x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n, y0, y1, z0, z1, kind, top)


REACH = 15.0  # metres: a longer ledge takes soot.py ten times as long


def _dense(pts, closed=False) -> list:
    """The same path with more stops on its long stretches."""
    p, out = [np.array(q, float) for q in pts], []
    for a, b in zip(p, p[1:] + (p[:1] if closed else [])):
        n = max(1, math.ceil(math.dist(a, b) / REACH))
        out += [tuple((a + (b - a) * i / n).tolist()) for i in range(n)]
    return out if closed else out + [tuple(p[-1].tolist())]


def _line(S, pts) -> list:
    return [S.w(*p) for p in pts]


def _box(x, w, y0, y1):
    return shapely.box(x - w / 2, y0, x + w / 2, y1)


def _arch(x, w, y0, y1, n=9):
    return shapely.union_all([shapely.box(x - w / 2, y0, x + w / 2, y1 - w / 2 + .01), shapely.Polygon([(x + w / 2 * math.cos(a), y1 - w / 2 + w / 2 * math.sin(a)) for a in np.linspace(0, math.pi, 2 * n + 1)])])


def _shaft(M, c, y0, y1, r, flutes=24, turn=0.0) -> None:
    """A tapering shaft with real hollows cut down it, a flat fillet between each two."""
    wide = o.TAU * r / flutes
    t, deep = np.array([0, .2, .33, .6, .87]), np.array([0, 0, .8, 1, .8]) * wide * .30
    a = turn + (np.arange(flutes)[:, None] + t[None]).ravel() * o.TAU / flutes
    a, d = np.append(a, turn + o.TAU), np.append(np.tile(deep, flutes), 0)
    ring = np.stack([(r - d) * np.cos(a), (r - d) * np.sin(a)], 1)
    g = np.roll(ring[:-1], -1, 0) - np.roll(ring[:-1], 1, 0)
    n = np.stack([g[:, 1], -g[:, 0]], 1)
    n /= np.hypot(*n.T)[:, None]
    n = np.vstack([n, n[:1]])
    H, rows = y1 - y0, [(1, 0), (.985, .36), (.93, .7), (.86, 1)]
    P = np.array([[(c[0] + x * k, y0 + H * h, c[1] + z * k) for x, z in ring] for k, h in rows])
    N = np.array([[(x, .006, z) for x, z in n]] * len(rows))
    uv = np.array([[(o.ROUND + q * r, H * h) for q in a] for _, h in rows])
    o.sheet(M, P, N, TRIM, uv)


def _column(M, c, y0, y1, r, d, fine, flutes=0, kind=TRIM, size="fc") -> None:
    """A Corinthian column: square plinth, two rolls, shaft, a capital of leaves. `flutes` 0: a smooth one."""
    if not fine:
        o.column(M, c, y0, y1, r, d=d, sides=8, fine=False, leaves=False)
        return
    cap, base, R = r * 2.25, r, r * .86
    M.box(c, d, (r * 1.38, r * 1.38), y0, y0 + base * .37, TRIM)
    o.lathe(M, c, [(r * x, y0 + base * y) for x, y in o.FOOT], 24, TRIM, crease=1.2)
    if flutes:
        _shaft(M, c, y0 + base, y1 - cap, r, flutes)
    else:
        o.lathe(M, c, [(r, y0 + base), (r * .985, y0 + (y1 - y0) * .36), (R, y1 - cap)], 24, TRIM, crease=1)
    _capital(M, c, y1 - cap, y1, R, d, kind, size)


def _capital(M, c, y0, y1, R, d, kind=TRIM, size="fc") -> None:
    cap = y1 - y0
    o.carved(M, size, c, y0, (-d[1], d[0]), (R, cap / 2.5, R), kind)
    o.lathe(M, c, [(R * 1.02, y0), (R * 1.05, y0 + cap * .30), (R * 1.14, y0 + cap * .55), (R * 1.36, y0 + cap * .80), (R * 1.44, y0 + cap * .88)], 16, kind, crease=1.2)


def _pilaster(W: Wall, x, w, y0, y1, z, proud, fine, flutes=0) -> None:
    """A flat column that stands `proud` out of a wall at z."""
    M, Y = W.M, W.S.y
    a = W.P(0, 0, z)[::2]
    if not fine:
        W.box(x - w / 2, x + w / 2, y0, y1, z, z + proud, TRIM)
        W.box(x - w * .6, x + w * .6, y1 - w, y1 - .02, z, z + proud * 1.5, TRIM)
        return
    o.pilaster(M, a, W.d, x, w, Y + y0, Y + y1, proud)
    if flutes:
        k, m = w * .86, w * .86 / flutes
        xs = [(-k / 2 + m * (i + t), e) for i in range(flutes) for t, e in ((0, .05), (.18, .05), (.3, .012), (.5, .0), (.7, .012), (.82, .05))] + [(k / 2, .05)]
        lo, hi = y0 + w * .62, y1 - w * 1.18
        q = np.array(xs)[::-1]
        g = np.gradient(q, axis=0)
        n = np.stack([g[:, 1], -g[:, 0]], 1)
        n /= np.hypot(*n.T)[:, None]
        n = n * np.sign(n[:, 1:])
        P = np.array([[W.P(x + u, y, z + proud + .02 + e) for u, e in q] for y in (lo, hi)])
        N = np.array([[(W.d[0] * i + W.n[0] * j, 0, W.d[1] * i + W.n[1] * j) for i, j in n]] * 2)
        o.sheet(M, P, N, TRIM, np.array([[(o.ROUND + u, y) for u, _ in q] for y in (0, hi - lo)]))
        W.box(x - k / 2, x + k / 2, lo - .06, lo, z + proud, z + proud + .07, TRIM)
        W.box(x - k / 2, x + k / 2, hi, hi + .06, z + proud, z + proud + .07, TRIM)


def _teeth(M, S, pts, y0, y1, o0, o1, step, wide=.5, kind=TRIM) -> None:
    """Blocks in a row under a cornice, along a path in the plan."""
    p = [np.array(q) for q in _line(S, pts)]
    for a, b in zip(p, p[1:]):
        L = math.hypot(*(b - a))
        n = int(L / step)
        if n < 1:
            continue
        d, h = (b - a) / L, wide * step / 2
        f = o.out(d)
        for i in range(n):
            u = (i + .5) * L / n
            A, B, E, F = o.at(a, d, u - h, o1), o.at(a, d, u + h, o1), o.at(a, d, u - h, o0), o.at(a, d, u + h, o0)
            U = lambda q, y: (q[0], S.y + y, q[1])
            quad(M, [U(A, y0), U(B, y0), U(B, y1), U(A, y1)], (f[0], 0, f[1]), kind)
            quad(M, [U(E, y0), U(A, y0), U(A, y1), U(E, y1)], (-d[0], 0, -d[1]), kind)
            quad(M, [U(B, y0), U(F, y0), U(F, y1), U(B, y1)], (d[0], 0, d[1]), kind)
            quad(M, [U(E, y0), U(F, y0), U(B, y0), U(A, y0)], (0, -1, 0), kind)


def _entablature(M, S, pts, y, h, out, fine, step=.0) -> None:
    """Architrave, frieze and cornice along a path; with dentils, and with brackets under the ledge where `step` tells how far apart."""
    o.entablature(M, _dense(_line(S, pts)), S.y + y, h, out, fine=fine)
    if fine and step:
        _teeth(M, S, pts, y + h * .70, y + h * .775, out + h * .08, out + h * .20, step * .42, .55)
        _teeth(M, S, pts, y + h * .785, y + h * .815, out + h * .14, out + h * .36, step, .45)


def _rail(W: Wall, x0, x1, y, h, z=0.0, posts=(), wide=.9, fine=True, step=.34) -> None:
    """A stone rail on turned balusters between broad blocks, whose middles are at `posts`."""
    M, Y = W.M, W.S.y
    W.box(x0, x1, y, y + h * .17, z - .2, z + .2, TRIM)
    W.box(x0, x1, y + h * .83, y + h, z - .22, z + .22, TRIM)
    W.box(x0, x1, y + h * .83, y + h, z + .2, z - .21, TRIM)
    if not fine:
        for f in (.1, -.1):
            W.box(x0, x1, y, y + h * .9, z, z + f, TRIM)
        return
    ends = [x0, *(q for p in sorted(posts) for q in (max(p - wide / 2, x0), min(p + wide / 2, x1))), x1]
    for p in posts:
        a, b = max(p - wide / 2, x0), min(p + wide / 2, x1)
        M.box(W.P((a + b) / 2, 0, z)[::2], W.d, ((b - a) / 2, .19), Y + y + h * .1, Y + y + h * .9, TRIM)
    for a, b in zip(ends[::2], ends[1::2]):
        n = round((b - a) / step)
        for i in range(n):
            q, lo, k = W.P(a + (b - a) * (i + .5) / n, 0, z)[::2], Y + y + h * .17, h * .66
            o.lathe(M, q, [(.09, lo), (.055, lo + k * .12), (.115, lo + k * .34), (.05, lo + k * .8), (.10, lo + k)], 6, TRIM, crease=2)


def _window(W: Wall, x, w, y0, y1, z=0.0, deep=.32, hood=None, fine=True, bars=(2, 4), frame=.2, sill=True, board=False) -> None:
    """What stands in and round a hole in a wall: glass far back, white bars, an architrave, a ledge or a little gable on brackets over it. `board`: it is filled in."""
    M, g = W.M, _box(x, w, y0, y1)
    if board:
        with wearing(M, BLANK=(K.STONE, BOARD, 5.1)):
            W.flat(g, z - deep, BLANK)
    else:
        W.flat(g, z - deep, GLASS)
    if not fine:
        return
    if bars and not board:
        b = z - deep
        for i in range(bars[0] + 1):
            c = x - w / 2 + w * i / bars[0]
            k = .055 if i in (0, bars[0]) else .022
            W.box(max(c - k, x - w / 2), min(c + k, x + w / 2), y0, y1, b, b + .07, TIMBER)
        for i in range(bars[1] + 1):
            c = y0 + (y1 - y0) * i / bars[1]
            k = .055 if i in (0, bars[1]) or i * 2 == bars[1] else .022
            W.box(x - w / 2, x + w / 2, max(c - k, y0), min(c + k, y1), b, b + .06, TIMBER)
    if frame:
        W.plate(_box(x, w + 2 * frame, y0, y1 + frame).difference(g), z + .10, z - .02, TRIM)
        W.plate(_box(x, w + 2 * frame + .12, y0, y1 + frame + .06).difference(_box(x, w + 2 * frame - .10, y0, y1 + frame - .05)), z + .15, z + .05, TRIM)
    if sill:
        W.box(x - w / 2 - frame - .14, x + w / 2 + frame + .14, y0 - .17, y0 - .006, z - .02, z + .26, TRIM, top=.03)
    if hood:
        h, t = w / 2 + frame + .28, y1 + frame + .30
        for s in (-1, 1):  # brackets beside the frame
            c = x + s * (w / 2 + frame + .10)
            W.box(c - .09, c + .09, t - .62, t, z - .02, z + .22, TRIM)
            W.box(c - .09, c + .09, t - .25, t, z + .2, z + .32, TRIM)
        W.box(x - h, x + h, t, t + .09, z - .02, z + .34, TRIM)
        W.box(x - h - .06, x + h + .06, t + .09, t + .19, z - .02, z + .42, TRIM)
        if hood == "gable":
            _gable(W, x, h + .06, t + .19, h * .42, z, .42)
        elif hood == "round":
            a = np.linspace(math.pi * .22, math.pi * .78, 13)
            r = (h + .06) / math.cos(a[0])
            arc = lambda r1: [(x + r1 * math.cos(q), t + .19 + r1 * math.sin(q) - r * math.sin(a[0])) for q in a]
            W.plate(shapely.Polygon([*arc(r), *arc(r - .14)[::-1]]), z + .42, z, TRIM)
            W.plate(shapely.Polygon(arc(r - .05)), z + .12, z, TRIM)


def _gable(W: Wall, x, half, y, rise, z, proud, t=.13) -> None:
    """A low gable: its field, and a ledge up both slopes."""
    W.plate(shapely.Polygon([(x - half, y), (x + half, y), (x, y + rise)]), z + proud * .35, z, TRIM)
    k = t / math.cos(math.atan2(rise, half))
    W.plate(shapely.Polygon([(x - half, y), (x - half + t * 1.5, y), (x, y + rise - k * .55), (x + half - t * 1.5, y), (x + half, y), (x + half, y + .03), (x, y + rise + k * .6), (x - half, y + .03)]), z + proud, z, TRIM)


def _rustic(W: Wall, x0, x1, y0, y1, holes, fine, course=.46, gap=.075, deep=.10, back=.5) -> None:
    """Courses of stone with deep joints between them, and holes through them."""
    H = shapely.union_all(holes) if holes else shapely.Polygon()
    wall = shapely.box(x0, y0, x1, y1).difference(H)
    if not fine:
        W.plate(wall, 0, -back, BLANK)
        return
    W.plate(shapely.box(x0, y0, x1, y1 + .3).difference(H), -deep, -back, BLANK)
    W.breaks = [x for q in holes for x in (q.bounds[0] - .27, (q.bounds[0] + q.bounds[2]) / 2, q.bounds[2] + .27)]
    n = round((y1 - y0) / course)
    h = (y1 - y0) / n
    for i in range(n):
        W.plate(wall.intersection(shapely.box(x0, y0 + h * i + gap / 2, x1, y0 + h * (i + 1) - gap / 2)), 0, -deep, BLANK)
    W.breaks = ()


def _hip(M, S, u0, u1, v0, v1, y, rise, kind=PITCHED, run=None) -> None:
    """A roof with four slopes over a rectangle, its ridge the long way; `run`: how far in they go before it is cut off flat."""
    a, b = u1 - u0, v1 - v0
    r = min(a, b) / 2 if run is None else run
    t = [(u0 + r, v0 + r), (u0 + r, v1 - r), (u1 - r, v1 - r), (u1 - r, v0 + r)]
    c = [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]
    for i in range(4):
        j = (i + 1) % 4
        q = [(c[i], y), (c[j], y), (t[j], y + rise)] + ([(t[i], y + rise)] if math.dist(t[i], t[j]) > .01 else [])
        _slope(M, S, q, kind)
    if run is not None:
        M.level(_line(S, t), S.y + y + rise, LEVEL)


def _block(M, S, u0, u1, v0, v1, y0, y1, kind=BLANK, top=None) -> None:
    M.box(S.w((u0 + u1) / 2, (v0 + v1) / 2), S.e, ((u1 - u0) / 2, (v1 - v0) / 2), S.y + y0, S.y + y1, kind, top)


def _loop(pts) -> list:
    """An outline the way walls run: left to right as seen from outside."""
    return list(pts) if shapely.Polygon(pts).exterior.is_ccw is False else list(pts)[::-1]


def _plain(M, S, pts, y1, fine, near=(), bay=4.2, foot=-1.0, rows=None, cornice=.9, parapet=1.0, board=False, roof=True, skip=()) -> None:
    """A range with regular windows in a wall, a cornice and a parapet. `near`: (height, polygon) of what it touches: where that is as high or higher it has no wall."""
    pts = _loop(pts)
    rows = rows or ([(1.5, 4.2, 1.25)] if y1 < 9 else [(1.4, 3.9, 1.2), (6.2, 9.2, 1.25)] if y1 < 14 else [(1.4, 3.9, 1.2), (6.6, 10.0, 1.3), (12.2, 14.2, 1.2)])
    high = shapely.union_all([g for h, g in near if h > y1 - .5] or [shapely.Polygon()]).buffer(.45)
    low = [(h, g.buffer(.45)) for h, g in near if h <= y1 - .5]
    for i, (p, q) in enumerate(zip(pts, pts[1:] + pts[:1])):
        if math.dist(p, q) < .4 or i in skip:
            continue
        free = shapely.LineString([p, q]).difference(high)
        for run in getattr(free, "geoms", [free]):
            if run.geom_type != "LineString" or run.length < .4:
                continue
            a, b = run.coords[0], run.coords[-1]
            W = Wall(M, S, a, b)
            at = max((h for h, g in low if g.contains(run.centroid)), default=foot)
            n = round((W.L - 1.2) / bay)
            holes = [(W.L * (k + .5) / n, w, r0, r1) for k in range(n) for r0, r1, w in rows if r0 > at + .3 and r1 < y1 - 1.2] if n > 0 else []
            W.plate(shapely.box(0, at, W.L, y1).difference(shapely.union_all([_box(*h) for h in holes])), 0, -.35, BLANK)
            for h in holes:
                _window(W, *h, fine=fine, deep=.3, bars=(2, 2) if fine else None, frame=.16, hood="flat" if fine and 5 < h[2] < 8 else None, board=board)
            if fine and at < 1 and y1 > 12:
                W.box(0, W.L, 5.2, 5.5, 0, .14, TRIM)
            line = _path(W, 0, W.L, 0)
            o.moulding(M, line, [(0, S.y + y1 - cornice), (.12, S.y + y1 - cornice), (.12, S.y + y1 - cornice * .6), (.45, S.y + y1 - cornice * .4), (.5, S.y + y1 - .08), (.5, S.y + y1), (-.3, S.y + y1 + .02)])
            if parapet:
                o.moulding(M, line, [(.05, S.y + y1), (.05, S.y + y1 + parapet * .85), (.13, S.y + y1 + parapet * .85), (.13, S.y + y1 + parapet), (-.35, S.y + y1 + parapet), (-.35, S.y + y1)])
    if roof:
        M.level(_line(S, pts), S.y + y1 + .05, LEVEL)


# ------------------------------------------------------------------------------------------------ the column

def _nelson(M, S, fine) -> None:
    P, Y = lambda u, v: S.w(C + u, v), S.y
    c, base = P(0, 0), 2.1
    out = [P(*q) for q in _loop(ARMS)]
    # the platform and the four arms on which the lions lie: panels of rough stone between smooth bands
    prof = [(.10, -1), (.10, .38), (.0, .46), (.0, base - .34), (.10, base - .30), (.10, base - .04), (.06, base), (-.3, base)]
    o.moulding(M, out, [(a, Y + b) for a, b in prof], closed=True, kind=BLANK)
    M.level(out, Y + base - .003, LEVEL)
    if fine:
        q = _loop(ARMS)
        with wearing(M, BLANK=(K.ROCK, "#a8a297", .3)):
            for a, b in zip(q, q[1:] + q[:1]):
                W = Wall(M, S, (C + a[0], a[1]), (C + b[0], b[1]))
                n = max(1, round(W.L / 3.2))
                for i in range(n):
                    W.box(W.L * i / n + .28, W.L * (i + 1) / n - .28, .62, base - .5, -.01, .05, BLANK)
    for k, h in enumerate((5.2, 4.4, 3.6)):  # three great steps
        y0, y1 = base + k * .85, base + (k + 1) * .85
        ring = [P(-h, -h), P(-h, h), P(h, h), P(h, -h)]
        o.moulding(M, ring, [(0, Y + y0 - .1), (0, Y + y1 - .16), (.07, Y + y1 - .13), (.07, Y + y1), (-1.2, Y + y1)], closed=True, kind=BLANK)
    foot, top, a = base + 2.55, 13.7, 2.6
    ring = lambda h: [P(-h, -h), P(-h, h), P(h, h), P(h, -h)]
    o.moulding(M, ring(a), [(e, Y + y) for e, y in ((.62, foot), (.62, foot + .55), (.50, foot + .62), (.42, foot + .8), (.20, foot + .95), (.12, foot + 1.12), (0, foot + 1.2))], closed=True)
    o.moulding(M, ring(a), [(0, Y + foot + 1.2), (0, Y + top - 1.55)], closed=True, kind=BLANK)
    o.moulding(M, ring(a), [(e, Y + y) for e, y in ((0, top - 1.55), (.08, top - 1.5), (.08, top - 1.3), (0, top - 1.25), (0, top - .85), (.14, top - .8), (.22, top - .62),
            (.30, top - .58), (.62, top - .52), (.62, top - .22), (.74, top - .1), (.74, top), (-1.2, top + .03))], closed=True)
    r, cap = 1.55, 40.55
    M.box(c, S.e, (2.05, 2.05), Y + top, Y + top + .55, TRIM)
    if fine:
        _teeth(M, S, [(C + u, v) for u, v in ((-a, -a), (-a, a), (a, a), (a, -a), (-a, -a))], top - .74, top - .58, .1, .24, .34, .55)
        o.lathe(M, c, [(r * x * 1.0, Y + top + .55 + 1.1 * (y - .35) / .65) for x, y in o.FOOT], 40, TRIM, crease=1.2)
        _shaft(M, c, Y + top + 1.65, Y + cap, r, 24)
    else:
        o.lathe(M, c, [(r * 1.35, Y + top + .5), (r, Y + top + 1.65), (r * .86, Y + cap)], 12, TRIM)
    # the capital was cast from old guns
    R, end = r * .86, 44.35
    if fine:
        _capital(M, c, Y + cap, Y + end, R, S.e, IRON, "nc")
    else:
        o.lathe(M, c, [(R, Y + cap), (R * 1.3, Y + cap + 2), (R * 1.9, Y + end)], 8, IRON)
    M.box(c, S.e, (1.5, 1.5), Y + end - .06, Y + end + .22, TRIM)
    o.lathe(M, c, [(1.34, Y + end + .22), (1.34, Y + end + .5), (1.05, Y + end + .7), (1.0, Y + end + 1.5), (1.16, Y + end + 1.62), (1.16, Y + end + 1.8), (0, Y + end + 1.8)], 24 if fine else 8, TRIM, crease=.5)
    _admiral(M, S, c, end + 1.8, 5.45, fine)
    _reliefs(M, S, a, foot + 1.35, top - 1.75, fine)
    for s in (-1, 1):
        for t in (-1, 1):
            q = S.w(C + s * 9.35, t * 9.35)
            f = np.array(S.w(C + s, t)) - np.array(P(0, 0))
            f /= np.hypot(*f)
            with wearing(M, IRON=(K.METAL, "#2b2c2b", 0)):
                M.box(q, f, (3.05, 1.42), Y + base - .01, Y + base + .16, IRON)
                o.carved(M, "nl" if fine else "fl", (q[0] + f[0] * .22, q[1] + f[1] * .22), Y + base + .14, f, (6.5 * s * t, 6.5, 6.5), IRON)


def _admiral(M, S, c, y, h, fine) -> None:
    """Somebody in a coat and a hat with two corners, worn across, one hand on a sword, a coil of rope behind him."""
    f, Y = -S.e, S.y + y
    g = np.array([-f[1], f[0]])
    with wearing(M, TRIM=(K.STONE, "#b9ae9c", 5.1)):
        o.carved(M, "nm" if fine else "fm", c, Y, f, (h * .97,) * 3)
        if not fine:
            return
        L = lambda a, b, t: (c[0] + g[0] * a + f[0] * b, Y + t, c[1] + g[1] * a + f[1] * b)
        a = np.linspace(-1, 1, 15)  # the brim turned up before and behind, higher in the middle
        top, low = -.10 + .66 * np.sqrt(np.maximum(1 - a * a, 0)) ** .8, -.18 * a * a
        for s in (-1, 1):
            q = np.array([[L(k * .74, .08 + s * (.33 * math.sqrt(max(1 - k * k, 0)) + .03) * w, h * .925 + lo + (hi - lo) * t) for t, w in ((0, .9), (.35, 1), (1, .35))] for k, hi, lo in zip(a, top, low)])
            for i in range(len(a) - 1):
                for j in range(2):
                    quad(M, [q[i, j], q[i + 1, j], q[i + 1, j + 1], q[i, j + 1]], (f[0] * s, .25, f[1] * s), TRIM)
        for i in range(len(a) - 1):  # its crown and its underside
            for t, e in ((2, 1), (0, -1)):
                k0, k1 = a[i], a[i + 1]
                W0, W1 = (.33 * math.sqrt(max(1 - k * k, 0)) + .03 for k in (k0, k1))
                m = .35 if t else .9
                y0, y1 = (top[i], top[i + 1]) if t else (low[i], low[i + 1])
                quad(M, [L(k0 * .74, .08 - W0 * m, h * .925 + y0), L(k1 * .74, .08 - W1 * m, h * .925 + y1), L(k1 * .74, .08 + W1 * m, h * .925 + y1), L(k0 * .74, .08 + W0 * m, h * .925 + y0)], (0, e, 0), TRIM)
        back = L(.05, -.62, 0)[::2]
        o.lathe(M, back, [(.46, Y), (.52, Y + .12), (.46, Y + .24), (.52, Y + .36), (.46, Y + .48), (.50, Y + .6), (.40, Y + .72), (0, Y + .74)], 14, TRIM, crease=2)
        A, B = np.array(L(.74, .28, 2.35)), np.array(L(.86, .02, .04))  # the sword
        d = (B - A) / np.linalg.norm(B - A)
        s0 = np.cross(d, (f[0], 0, f[1]))
        s0 /= np.linalg.norm(s0)
        s1 = np.cross(d, s0)
        for i in range(4):
            u, v = ((s0, s1), (s1, -s0), (-s0, -s1), (-s1, s0))[i]
            quad(M, [A + (u - v) * .055, A + (u + v) * .055, B + (u + v) * .035, B + (u - v) * .035], u, TRIM)


def _reliefs(M, S, a, y0, y1, fine) -> None:
    """A square of bronze sunk in each side of the pedestal, with a crowd at sea and on land in it."""
    half = 2.18
    M.wear = M.wear | {IRON: (K.METAL, "#403b33", 0)}
    for i, (p, q) in enumerate((((-a, -a), (-a, a)), ((-a, a), (a, a)), ((a, a), (a, -a)), ((a, -a), (-a, -a)))):
        W = Wall(M, S, (C + p[0], p[1]), (C + q[0], q[1]))
        x, g = W.L / 2, shapely.box(W.L / 2 - half, y0, W.L / 2 + half, y1)
        W.plate(shapely.box(x - half - .22, y0 - .22, x + half + .22, y1 + .22).difference(g), .13, 0, TRIM)
        W.flat(g, .03, IRON)
        W.plate(g.difference(g.buffer(-.1, join_style="mitre")), .2, .02, IRON)
        if not fine:
            continue
        H = y1 - y0
        rng = np.random.default_rng(i + 3)
        W.box(x - half + .1, x + half - .1, y0 + .1, y0 + .42, .02, .34, IRON, top=.1)
        for row, (n, up, tall, deep) in enumerate(((7, .40, .52, .5), (6, .30 * H, .47, .4), (5, .50 * H, .40, .3))):
            for k in range(n):
                u = x + (k - (n - 1) / 2) * (2 * half - 1.3) / n * 1.03 + rng.uniform(-.1, .1)
                s = tall * H * rng.uniform(.86, 1.05)
                turn = rng.uniform(-.7, .7)
                way = W.n + W.d * turn
                o.carved(M, ("f" if row == 0 else "t") + str(int(rng.integers(0, 6))), W.P(u, 0, .10 - .02 * row)[::2], S.y + y0 + up, way, (s * rng.choice([-1, 1]), s, s * deep), IRON)
        for k in range(4):  # spars and ropes, or trees, behind them
            u = x - half + .75 + k * (2 * half - 1.5) / 3 + rng.uniform(-.15, .15)
            lean = rng.uniform(-.5, .5)
            t0, t1 = W.P(u, y0 + .55 * H, .08), W.P(min(max(u + lean, x - half + .7), x + half - .7), y1 - .15, .08)
            M.bar(t0, t1, .10, .10, K.HEWN, IRON)
            for m in (.5, .85):
                q0 = (np.array(t0) * (1 - m) + np.array(t1) * m)
                e = np.array([W.d[0], .15 * lean, W.d[1]]) * (.45 - .1 * m)
                M.bar(q0 - e, q0 + e, .07, .07, K.HEWN, IRON)


# ------------------------------------------------------------------------------------------------ the gallery

FOOT, HEAD, LID = 2.5, 13.0, 15.2  # the columns' feet and heads, the top of the cornice


def _gallery(M, S, fine) -> None:
    # back and sides: the same cornice, blind windows, no show
    _plain(M, S, GALLERY, LID, fine, bay=5.2, foot=-1.5, rows=[(3.0, 5.6, 1.4), (9.0, 11.2, 1.3)], cornice=1.3, parapet=1.35, board=True, skip=_ours(GALLERY), roof=False)
    M.level(_line(S, [(1.5, -9), (1.5, 9), (12.95, 9), *[(max(u, 9) + .2, v) for u, v in GALLERY[14:]], *[(max(u, 9) + .2, v) for u, v in GALLERY[:11]], (12.95, -9)]), S.y + LID + .04, LEVEL)
    X = lambda s, a, b, u: Wall(M, S, (u, min(s * a, s * b)), (u, max(s * a, s * b)))
    for s in (-1, 1):
        _bay_wall(X(s, 56.6, 71, 13.0), 3, fine)
        _end_pavilion(M, S, s, fine)
        _bay_wall(X(s, 38.1, 47.1, 9.5), 3, fine)
        _lesser(M, S, s, fine)
        _bay_wall(X(s, 16.6, 25.7, 9.6), 3, fine)
        W = X(s, 10.4, 16.6, 7.1)
        # its two flat columns, and a window beside them, next to the portico
        xs = [(.65, 3.95), (2.3, 5.05)] if s < 0 else [(W.L - .65, W.L - 3.95), (W.L - 2.3, W.L - 5.05)]
        _bay_wall(W, 0, fine, sorted(xs[1]))
        for x in xs[0]:
            _pilaster(W, x, 1.15, FOOT, HEAD, 0, .42, fine)
        for a, b, v in ((9.6, 7.1, 16.6), (13.0, 7.7, 56.6), (9.5, 7.7, 47.1)):  # the returns
            q = ((a, s * v), (b, s * v))[::1 if (s < 0) == (v != 47.1) else -1]
            _bay_wall(Wall(M, S, *q), 0, fine)
    line = [(29.2, -70.9), (13.0, -70.9), (13.0, -56.6), (7.4, -56.6), (7.4, -47.1), (9.5, -47.1), (9.5, -37.9), (6.45, -37.9), (6.45, -25.9), (9.6, -25.9), (9.6, -16.6), (6.75, -16.6), (6.75, -10.05), (-.62, -10.05)]
    path = line[1:] + [(u, -v) for u, v in line[1:][::-1]]
    _entablature(M, S, path, HEAD, LID - HEAD, .0, fine, .62)
    for a, b in zip(path, path[1:]):  # the rail over it, but not over the porticoes
        W = Wall(M, S, a, b)
        if min(a[0], b[0]) < 6 or min(a[0], b[0]) < 6.5 and W.L < 20 or W.L < 3.2:
            continue
        if min(a[0], b[0]) == 6.45:
            continue
        n = max(1, round(W.L / 3))
        _rail(W, .0, W.L, LID, 1.4, -.35, [.45, *[W.L * k / n for k in range(1, n)], W.L - .45], 1.0, fine, .36)
    _portico(M, S, fine)
    _dome(M, S, fine)
    glass = (K.PANE, "#727a7d", 0)
    with wearing(M, PITCHED=glass, LEVEL=(K.METAL, "#8d9493", 0)):  # the rooms are lit from above
        for u0, u1, v0, v1 in ((12, 21, -46, -14), (12, 21, 14, 46), (15, 27, -69, -49), (15, 27, 49, 69), (25, 34, -64, -38), (25, 34, -34, -8), (25, 34, 8, 34), (25, 34, 38, 60), (38, 48, -64, -10), (38, 48, 10, 60), (52, 62, -64, -10),
                               (52, 62, 10, 60), (66, 81, -64, -36), (66, 80, -30, 4), (84, 94, -76, -40), (100, 112, -76, -40)):
            _block(M, S, u0, u1, v0, v1, LID, LID + 1.7, LEVEL)
            _hip(M, S, u0, u1, v0, v1, LID + 1.7, 2.1, run=(min(u1 - u0, v1 - v0)) * .36)
            if fine:
                for v in np.arange(v0 + 2, v1 - 1.9, 2.6 if u0 < 20 else 5.2):
                    r = (u1 - u0) * .36
                    for a, b in ((u0, u0 + r), (u1, u1 - r)):
                        if v0 + r < v < v1 - r:
                            M.bar((*(q := S.w(a, v))[:1], S.y + LID + 1.72, q[1]), (*(q := S.w(b, v))[:1], S.y + LID + 3.83, q[1]), .07, .07, K.HEWN, LEVEL)
    o.lathe(M, S.w(43, 0), [(6.5, S.y + LID), (6.5, S.y + LID + 3), (6.8, S.y + LID + 3.05), (6.8, S.y + LID + 3.2), (6.4, S.y + LID + 3.2)], 8, BLANK, crease=.1)
    with wearing(M, PITCHED=glass):
        o.lathe(M, S.w(43, 0), [(6.6, S.y + LID + 3.2), (4.2, S.y + LID + 5.6), (1.2, S.y + LID + 6.8), (1.2, S.y + LID + 7.8), (0, S.y + LID + 8.4)], 8, PITCHED, crease=.1)


def _ours(outline) -> list:
    """Which edges of the outline, as _plain counts them, are made by hand."""
    q = _loop(outline)
    return [i for i, (a, b) in enumerate(zip(q, q[1:] + q[:1])) if max(a[0], b[0]) < 13.5]


def _bay_wall(W: Wall, n, fine, at=()) -> None:
    """Blind stone in two storeys: a plinth, windows with a hood, a band, and over them windows that were walled up."""
    xs = at or [W.L * (i + .5) / n for i in range(n)]
    low, up = [(x, 1.35, 3.0, 5.7) for x in xs], [(x, 1.25, 9.1, 11.4) for x in xs]
    W.plate(shapely.box(0, -1.5, W.L, HEAD + .4).difference(shapely.union_all([_box(*q) for q in low + up])), 0, -.4, BLANK)
    for q in low:
        _window(W, *q, fine=fine, deep=.36, hood="flat", bars=(3, 4), frame=.22)
    for q in up:
        _window(W, *q, fine=fine, deep=.24, bars=None, frame=.2, board=True)
    W.box(0, W.L, -1.5, FOOT - .28, 0, .22, BLANK)
    W.box(0, W.L, FOOT - .28, FOOT, 0, .30, TRIM, top=.06)
    W.ledge(8.55, .34, .2)
    if fine:
        for y in np.arange(FOOT + .52, 8.1, .52):  # shallow joints
            for a, b in zip([0, *[x + 1.05 for x in xs]], [*[x - 1.05 for x in xs], W.L]):
                if b - a > .5:
                    W.box(a, b, y, y + .035, 0, .012, TRIM)


def _end_pavilion(M, S, s, fine) -> None:
    """Near each end the front steps forward with four flat columns, under a turret like a pepper pot."""
    v0, v1 = sorted((s * 47.1, s * 56.6))
    W = Wall(M, S, (7.7, v0), (7.7, v1))
    c = W.L / 2
    _bay_wall(W, 0, fine, [c])
    for x in (.75, 2.75, W.L - 2.75, W.L - .75):
        _pilaster(W, x, 1.1, FOOT, HEAD, 0, .34, fine)
    q, Y = S.w(12.5, s * 51.75), S.y
    M.box(q, S.e, (2.4, 2.4), Y + LID, Y + LID + 1.9, BLANK)
    M.box(q, S.e, (2.6, 2.6), Y + LID + 1.9, Y + LID + 2.15, TRIM, under=True)
    y, n = LID + 2.15, 8
    o.lathe(M, q, [(2.0, Y + y), (2.0, Y + y + .5), (1.72, Y + y + .55)], 24 if fine else 8, TRIM, crease=.4)
    o.lathe(M, q, [(1.25, Y + y + .5), (1.25, Y + y + 4.0)], 16 if fine else 8, BLANK)
    if fine:
        for k in range(n):
            a = (k + .5) * o.TAU / n
            _d = (math.cos(a), math.sin(a))
            p = (q[0] + _d[0] * 1.55, q[1] + _d[1] * 1.55)
            o.column(M, p, Y + y + .55, Y + y + 3.7, .19, d=(-_d[1], _d[0]), sides=10, leaves=False)
            e = k * o.TAU / n
            f = (math.cos(e), math.sin(e))
            o.opening(M, (q[0] + f[0] * 1.2, q[1] + f[1] * 1.2), (f[1], -f[0]), 0, .55, Y + y + .9, Y + y + 3.3, 2, SHEET, frame=0, o=.04, sill=False)
    o.lathe(M, q, [(1.7, Y + y + 3.7), (1.75, Y + y + 4.05), (2.0, Y + y + 4.2), (2.0, Y + y + 4.4), (1.6, Y + y + 4.45)], 24 if fine else 8, TRIM, crease=.4)
    prof = [(1.66 * math.cos(t), Y + y + 4.45 + 1.75 * math.sin(t)) for t in np.linspace(0, 1.42, 8 if fine else 4)]
    o.lathe(M, q, prof, 24 if fine else 8, TRIM, crease=1)
    if fine:
        o.ribs(M, q, prof, 16, .07, TRIM, proud=.05)
    o.lathe(M, q, [(.3, Y + y + 6.15), (.2, Y + y + 6.4), (.32, Y + y + 6.6), (.12, Y + y + 6.9), (0, Y + y + 7.2)], 10 if fine else 5, TRIM, crease=2)


def _lesser(M, S, s, fine) -> None:
    """A smaller portico of four columns, the middle two farther apart, with a door behind them and an attic over it."""
    c, Y = s * 31.9, S.y
    B = Wall(M, S, (9.6, c - 6.2), (9.6, c + 6.2))
    door, L = _box(6.2, 2.1, FOOT - .6, 6.4), B.L
    side = [(x, 1.5, 3.4, 6.2) for x in (2.1, L - 2.1)]
    niche = [_arch(x, 1.6, 8.9, 12.0) for x in (2.1, 6.2, L - 2.1)]
    B.plate(shapely.box(0, -1.5, L, HEAD + .3).difference(shapely.union_all([door, *niche, *[_box(*q) for q in side]])), 0, -.7, BLANK)
    B.flat(door, -.65, SHEET)
    for g in niche:
        with wearing(M, BLANK=(K.STONE, "#b5ab9a", 5.1)):
            B.flat(g, -.62, BLANK)
        if fine:
            x = g.centroid.x
            o.carved(M, f"f{int(x) % 6}", B.P(x, 0, -.2)[::2], Y + 9.1, B.n, (2.3, 2.3, 2.3))
            B.plate(g.buffer(.16).difference(g).intersection(shapely.box(0, 8.9, L, 20)), .1, 0, TRIM)
    for q in side:
        _window(B, *q, fine=fine, deep=.5, hood="flat", bars=(3, 4))
    B.plate(_box(6.2, 2.9, FOOT - .6, 6.8).difference(door), .16, 0, TRIM)
    if fine:
        B.box(4.5, 7.9, 6.8, 7.15, 0, .5, TRIM)
        B.ledge(8.3, .4, .25)
    W = Wall(M, S, (6.3, c - 6.2), (6.3, c + 6.2))
    for x0, x1 in ((0, 4.25), (L - 4.25, L)):  # each pair of columns on a block, steps between them
        W.box(x0, x1, -1.5, FOOT - .25, -3.3, .0, BLANK)
        W.box(x0 - .06, x1 + .06, FOOT - .25, FOOT, -3.3, .08, TRIM)
    n = 10 if fine else 4
    for k in range(n):
        W.box(4.25, L - 4.25, -1.5, FOOT - .6 - k * 1.9 / n - .02, -3.3, -1.9 + 1.7 * (k + 1) / n, TRIM)
    for x in (.85, 3.55, L - 3.55, L - .85):
        _column(M, W.P(x, 0, -.72)[::2], Y + FOOT, Y + HEAD, .52, W.d, fine)
    for m, u in ((-1, 0), (1, 0)):  # the ends are closed by a flat column against the wall
        T = Wall(M, S, (9.6, c + m * 5.75), (8.7, c + m * 5.75)) if m < 0 else Wall(M, S, (8.7, c + m * 5.75), (9.6, c + m * 5.75))
        _pilaster(T, .45, .8, FOOT, HEAD, 0, .1, fine)
        T.box(0, T.L, FOOT, HEAD, -.7, 0, BLANK)
    quad(M, [(*(q := S.w(u, v))[:1], Y + HEAD + .01, q[1]) for u, v in ((6.5, c - 6), (6.5, c + 6), (9.6, c + 6), (9.6, c - 6))], (0, -1, 0), TRIM)
    A = Wall(M, S, (7.0, c - 6.0), (7.0, c + 6.0))  # the attic
    for z0, z1, y0, y1, k in ((-3.5, 0, LID, LID + .35, TRIM), (-3.4, -.12, LID + .35, LID + 1.55, BLANK), (-3.5, .05, LID + 1.55, LID + 1.8, TRIM)):
        _block(M, S, 7.0 - z1, 7.0 - z0, c - 6.0 - z1 * .3, c + 6.0 + z1 * .3, y0, y1, k)
    A.box(3.4, A.L - 3.4, LID + .3, LID + 2.3, -2.4, .1, BLANK)
    A.box(3.25, A.L - 3.25, LID + 2.3, LID + 2.5, -2.5, .22, TRIM)


def _portico(M, S, fine) -> None:
    """Eight columns before, two deep, up on a podium with a flight of steps to each side of it, under a low gable with nothing in it."""
    Y = S.y
    F = Wall(M, S, (-.9, -10.4), (-.9, 10.4))
    pod = [(7.2, -10.4), (-.9, -10.4), (-.9, 10.4), (7.2, 10.4)]
    o.moulding(M, _line(S, pod), [(e, Y + y) for e, y in ((.42, -1.5), (.42, .5), (.22, .56), (.22, 1.15), (0, 1.2), (0, FOOT - .32), (.1, FOOT - .28), (.1, FOOT - .02), (-1, FOOT - .02))])
    M.level(_line(S, pod), Y + FOOT - .025, TRIM)
    r, d = .53, F.d
    front = [-9.52 + 2.72 * i for i in range(8)]
    for v in front:
        _column(M, S.w(-.05, v), Y + FOOT, Y + HEAD, r, d, fine)
    for s in (-1, 1):
        _column(M, S.w(2.85, s * 9.52), Y + FOOT, Y + HEAD, r, d, fine)
        _column(M, S.w(2.85, s * 4.08), Y + FOOT, Y + HEAD, r, d, fine)
        T = Wall(M, S, (7.1, -9.95), (6.0, -9.95)) if s < 0 else Wall(M, S, (6.0, 9.95), (7.1, 9.95))
        T.box(0, 1.1, FOOT, HEAD, -.9, 0, BLANK)
        _pilaster(T, .55, .95, FOOT, HEAD, 0, .08, fine)
        # the flight: it climbs along the front toward the portico
        n = 15 if fine else 5
        for k in range(n):
            a, b = 10.4 + 4.9 * k / n, 10.4 + 4.9 * (k + 1) / n
            _block(M, S, .55, 4.8, *sorted((s * a, s * b)), -1.5, (FOOT - .05) * (1 - k / n), TRIM)
        for u0, u1 in ((-.1, .55), (4.8, 5.3)):  # walls beside it
            _block(M, S, u0, u1, *sorted((s * 10.4, s * 15.3)), -1.5, 1.0, BLANK)
            _block(M, S, u0 - .06, u1 + .06, *sorted((s * 10.45, s * 15.4)), 1.0, 1.2, TRIM)
            A, B = S.w((u0 + u1) / 2, s * 10.6), S.w((u0 + u1) / 2, s * 15.2)
            M.bar((A[0], Y + FOOT + .9, A[1]), (B[0], Y + 2.0, B[1]), .06, .06, K.ROD, IRON)
            for t in np.linspace(0, 1, 6):
                q = np.array(A) * (1 - t) + np.array(B) * t
                M.bar((q[0], Y + 1.2, q[1]), (q[0], Y + (FOOT + .9) * (1 - t) + 2.0 * t, q[1]), .04, .04, K.ROD, IRON)
    B = Wall(M, S, (7.1, -10.4), (7.1, 10.4))
    c = B.L / 2
    doors = [_box(c, 2.5, FOOT - .1, 7.4), _box(c - 5.45, 1.7, FOOT - .1, 6.4), _box(c + 5.45, 1.7, FOOT - .1, 6.4)]
    B.plate(shapely.box(0, FOOT - .1, B.L, HEAD + .3).difference(shapely.union_all(doors)), 0, -.7, BLANK)
    for g in doors:
        x0, y0, x1, y1 = g.bounds
        B.flat(g, -.62, SHEET)
        B.plate(shapely.box(x0 - .3, y0, x1 + .3, y1 + .32).difference(g), .14, 0, TRIM)
        B.box(x0 - .5, x1 + .5, y1 + .32, y1 + .6, 0, .4, TRIM)
        if fine:
            with wearing(M, TIMBER=(K.WOOD, "#4a3626", 0)):
                for a, b in ((x0 + .06, (x0 + x1) / 2 - .02), ((x0 + x1) / 2 + .02, x1 - .06)):
                    B.box(a, b, y0, y1 - 1.1, -.6, -.5, TIMBER)
    for x in (c - 9.52, c - 2.72 * 1.3, c + 2.72 * 1.3, c + 9.52):
        _pilaster(B, x, .95, FOOT, HEAD, 0, .2, fine)
    B.ledge(8.6, .35, .22)
    quad(M, [(*(q := S.w(u, v))[:1], Y + HEAD + .012, q[1]) for u, v in ((-.6, -10), (-.6, 10), (7.1, 10), (7.1, -10))], (0, -1, 0), TRIM)
    P = lambda v: S.w(-.62, v)
    rise = 2.75
    o.pediment(M, P(-10.05), P(10.05), Y + LID, rise, 0, .5, ledge=LID - HEAD)
    # its roof runs back to a plain block under the dome
    k, w = (LID - HEAD) * .34, 10.05 + (LID - HEAD) * .42
    for s in (-1, 1):
        _slope(M, S, [((-.6, s * w), LID + k - .02), ((-.6, 0), LID + rise + k - .02), ((9, 0), LID + rise + k - .02), ((9, s * w), LID + k - .02)], LEVEL)
        T = Wall(M, S, (7.1, -w), (-.6, -w)) if s < 0 else Wall(M, S, (-.6, w), (7.1, w))
        T.flat(shapely.box(0, LID - .01, 7.7, LID + k), 0, TRIM)


def _dome(M, S, fine) -> None:
    c, Y, r = S.w(9.6, 0), S.y, 4.75
    for s in (-1, 1):  # the attic beside the gable
        _block(M, S, 7.4, 14.5, *sorted((s * 5, s * 12.6)), LID, LID + 1.75, BLANK)
        _block(M, S, 7.25, 14.6, *sorted((s * 5, s * 12.75)), LID + 1.75, LID + 2.0, TRIM)
    _block(M, S, 6.2, 14.6, -5.6, 5.6, LID, LID + 2.6, BLANK)
    n = 48 if fine else 14
    y0, y1 = LID + 2.2, LID + 6.0
    o.lathe(M, c, [(r + .25, Y + y0), (r + .25, Y + y0 + .45), (r, Y + y0 + .5), (r, Y + y1)], n, BLANK, crease=.4)
    o.lathe(M, c, [(r, Y + y1), (r + .12, Y + y1 + .05), (r + .12, Y + y1 + .2), (r + .42, Y + y1 + .35), (r + .42, Y + y1 + .55), (r + .1, Y + y1 + .62), (r - .15, Y + y1 + .95), (r - .3, Y + y1 + .95)], n, TRIM, crease=.4)
    if fine:
        for k in range(8):
            a = (k + .5) * o.TAU / 8 + math.atan2(-S.e[1], -S.e[0])
            f = (math.cos(a), math.sin(a))
            q, d = (c[0] + f[0] * (r + .0), c[1] + f[1] * (r + .0)), (f[1], -f[0])
            o.opening(M, q, d, 0, .95, Y + y0 + 1.0, Y + y1 - .5, 2, GLASS, frame=.2, proud=.12, sill=True)
            for u in (-.24, 0, .24):
                M.ledge(o.at(q, d, u - .03), o.at(q, d, u + .03), Y + y0 + 1.0, Y + y1 - .62, .09)
            for y in np.arange(y0 + 1.35, y1 - .8, .36):
                M.ledge(o.at(q, d, -.45), o.at(q, d, .45), Y + y, Y + y + .05, .085)
    y2, R = y1 + .95, r - .32
    prof = [(R * math.cos(t), Y + y2 + 4.75 * math.sin(t)) for t in np.linspace(0, 1.40, 15 if fine else 5)]
    with wearing(M, SHEET=(K.METAL, "#6c6f6f", 0), PITCHED=(K.METAL, "#7f8282", 0)):
        o.lathe(M, c, prof, n, SHEET, crease=1)
        if fine:  # lead, dressed in scales between its ribs
            o.ribs(M, c, prof, 24, .10, PITCHED, proud=.08)
            for i, (r0, h0) in enumerate(prof[1:-2]):
                t = 1.40 * (i + 1) / 14
                for k in range(24):
                    a = (k + .5) * o.TAU / 24
                    m = min(.36, r0 * .085)
                    N = np.array([math.cos(t) * math.cos(a), math.sin(t), math.cos(t) * math.sin(a)])
                    A, U = np.array([-math.sin(a), 0, math.cos(a)]), np.array([-math.sin(t) * math.cos(a), math.cos(t), -math.sin(t) * math.sin(a)])
                    p = np.array([c[0] + r0 * math.cos(a), h0, c[1] + r0 * math.sin(a)]) + N * .03
                    e = [p + A * m * x + U * m * z + N * w for x, z, w in ((0, -.8, .07), (.95, -.1, .02), (.6, .75, 0), (-.6, .75, 0), (-.95, -.1, .02))]
                    quad(M, e, N, PITCHED)
    y3 = y2 + 4.68
    o.lathe(M, c, [(1.15, Y + y3 - .25), (1.15, Y + y3 + .1), (.95, Y + y3 + .15), (.62, Y + y3 + .3), (.62, Y + y3 + 1.9), (.9, Y + y3 + 2.0), (.9, Y + y3 + 2.15), (.6, Y + y3 + 2.3),
            (.42, Y + y3 + 2.75), (.12, Y + y3 + 3.1), (.2, Y + y3 + 3.3), (0, Y + y3 + 3.6)],
            16 if fine else 6, TRIM, crease=.5)
    if fine:
        for k in range(8):
            a = k * o.TAU / 8
            f = (math.cos(a), math.sin(a))
            o.opening(M, (c[0] + f[0] * .60, c[1] + f[1] * .60), (f[1], -f[0]), 0, .26, Y + y3 + .5, Y + y3 + 1.7, 2, SHEET, frame=0, sill=False)


# ------------------------------------------------------------------------------------------------ the palace

RUST, SILL = 6.75, 7.75  # the top of the ground floor's rough courses; of the rail over it, where the columns stand


def _palace(M, S, fine) -> None:
    for v0, v1 in ((-40.4, -9.4), (9.4, 40.4)):
        _wing(M, S, (2.4, v0), (2.4, v1), 7, 18.9, 21.3, fine, arch=3)
    for p, q in (((23.2, -53.85), (.9, -53.85)), ((.9, 53.85), (23.2, 53.85))):
        _wing(M, S, p, q, 5, 20.0, 22.5, fine)
    _pavilion(M, S, 0, 9.4, 4.75, 0, 1.83, 3.65, 3.6, 27.2, fine, True)
    for v in (-47.12, 47.12):
        _pavilion(M, S, v, 6.72, 4.55, .9, 1.72, 3.3, 2.6, 25.1, fine, False)
    # behind them a deck, slates and chimneys
    M.level(_line(S, [(3.4, -40.6), (3.4, 40.6), (16.3, 40.6), (16.3, -40.6)]), S.y + 21.33, LEVEL)
    for s in (-1, 1):
        M.level(_line(S, [(1.7, s * 40.5), (1.7, s * 53.1), (23.2, s * 53.1), (23.2, s * 40.5)]), S.y + 22.53, LEVEL)
        _hip(M, S, 5.5, 22, *sorted((s * 41.8, s * 52)), 22.5, 2.6, run=3.6)
        _hip(M, S, 5.0, 15.2, *sorted((s * 11, s * 39.5)), 21.3, 2.5, run=3.6)
        for v in (15, 24.5, 34.5):
            _block(M, S, 9.2, 10.8, s * v - 1.4, s * v + 1.4, 21.4, 25.6)
            _block(M, S, 9.05, 10.95, s * v - 1.55, s * v + 1.55, 25.6, 25.9, TRIM)
            for k in range(4 if fine else 0):
                o.lathe(M, S.w(10, s * v - 1.05 + .7 * k), [(.2, S.y + 25.9), (.16, S.y + 26.7), (.2, S.y + 26.75), (0, S.y + 26.75)], 8, BLANK)
    # the court's side of the front range, and the older ranges round the court, of Bath stone
    whole = [(h, shapely.Polygon(q)) for h, q in REST]
    front = (21.3, shapely.Polygon(FRONT))
    with wearing(M, BLANK=(K.STONE, BATH, .7), TRIM=(K.STONE, "#d9cfba", 5.1)):
        q = _loop(FRONT)
        _plain(M, S, FRONT, 21.3, fine, near=whole, roof=False, skip=[i for i, (a, b) in enumerate(zip(q, q[1:] + q[:1])) if min(a[0], b[0]) < 15 or abs(a[1]) > 50 and abs(b[1]) > 50])
        for i, (h, g) in enumerate(REST):
            _plain(M, S, g, h, fine and h > 9, near=[front, *whole[:i], *whole[i + 1:]], parapet=1.1 if h > 9 else .8)
        for u0, u1, v0, v1, y in ((29, 68, 42.3, 51, 16.5), (74, 118, 43, 53, 16.5), (96, 118, 30, 42, 16.5), (29, 71, -47, -41, 16.5), (75, 90, -62, -41, 16.5), (95, 116, -61, -29, 16.5),
                (90, 121, -82, -66, 21), (75, 85, -81, -65, 16.5), (112, 119, -18, 20, 21)):
            _hip(M, S, u0, u1, v0, v1, y, 2.4, run=min(u1 - u0, v1 - v0) * .38)
        _bow(M, S, fine)
        _court_portico(M, S, fine)


def _path(W, x0, x1, z):
    return _dense([W.P(x0, 0, z)[::2], W.P(x1, 0, z)[::2]])


def _low_floor(W: Wall, x0, x1, xs, fine, arch=None) -> None:
    """The ground floor: deep-jointed courses on a smooth foot, windows, and little ones over them. `arch`: which bay is a way through."""
    ways = [xs[arch]] if arch is not None else []
    low, up = [(x, 1.2, 1.5, 3.45) for x in xs if x not in ways], [(x, 1.05, 4.6, 5.25) for x in xs if x not in ways]
    gates = [_arch(x, 2.8, -1.5, 4.7) for x in ways]
    W.breaks = [q[0] + s * .87 for q in low for s in (-1, 1)]
    W.plate(shapely.box(x0, -1.5, x1, .75).difference(shapely.union_all(gates) if gates else shapely.Polygon()), .1, -.5, BLANK)
    _rustic(W, x0, x1, .75, RUST - .35, [*[_box(*q) for q in low + up], *gates], fine)
    for q in low:
        _window(W, *q, fine=fine, deep=.4, frame=.12, bars=(3, 4))
        if fine:
            W.plate(shapely.Polygon([(q[0] - .16, 3.5), (q[0] + .16, 3.5), (q[0] + .24, 4.05), (q[0] - .24, 4.05)]), .12, 0, TRIM)
    for q in up:
        _window(W, *q, fine=fine, deep=.4, frame=.12, bars=(3, 2))
    for g, x in zip(gates, ways):
        _gate(W, g, x, 2.8, 4.7, fine)
    _floor_ledge(W, x0, x1)


def _floor_ledge(W, x0, x1) -> None:
    Y = W.S.y
    o.moulding(W.M, _path(W, x0, x1, 0), [(0, Y + RUST - .35), (.08, Y + RUST - .33), (.12, Y + RUST - .2), (.38, Y + RUST - .13), (.38, Y + RUST - .02), (.3, Y + RUST), (-1.6, Y + RUST + .01)], ends=True)


def _gate(W: Wall, g, x, w, y1, fine) -> None:
    """An arch with a ring of wedges round it, and iron gates touched with gold in its shade."""
    M, r, c = W.M, w / 2, y1 - w / 2
    n = 13
    for i in range(n):
        a, b = (math.pi * (i + e) / n for e in (.04, .96))
        k = .95 if i == n // 2 else .72
        W.plate(shapely.Polygon([(x + q * math.cos(t), c + q * math.sin(t)) for q, t in ((r, a), (r + k, a), (r + k, b), (r, b))]), .13 if i == n // 2 else .07, -.4, BLANK)
    for s in (-1, 1):  # the reveals go far back
        quad(M, [W.P(x + s * r, y, z) for y, z in ((-1.5, -.45), (-1.5, -2.6), (c, -2.6), (c, -.45))], (-W.d[0] * s, 0, -W.d[1] * s), BLANK)
    t = np.linspace(0, math.pi, 13)
    for a, b in zip(t, t[1:]):
        quad(M, [W.P(x + r * math.cos(k), c + r * math.sin(k), z) for k, z in ((a, -.45), (a, -2.6), (b, -2.6), (b, -.45))], (-W.d[0] * math.cos((a + b) / 2), -math.sin((a + b) / 2), -W.d[1] * math.cos((a + b) / 2)), BLANK)
    with wearing(M, SHEET=(K.METAL, "#33343a", 0)):  # the court beyond, in the shade
        W.flat(g, -2.55, SHEET)
    if not fine:
        return
    m = 2 * round(w / .26)
    for i in range(m + 1):
        u = x - r + w * i / m
        top = c + math.sqrt(max(r * r - (u - x) ** 2, 0)) - .03
        k = .05 if i in (0, m // 2, m) else .016
        W.box(max(u - k, x - r), min(u + k, x + r), .02, top, -1.5, -1.5 + 2 * k, IRON)
        if 0 < i < m and i != m // 2:  # a leaf of gold on every bar
            for y in (1.62, c - .22):
                W.plate(shapely.Polygon([(u - .045, y), (u, y - .06), (u + .045, y), (u, y + .14)]), -1.44, -1.46, GILT)
    for y in (.12, 1.25, 1.42, c - .06, c + .1):
        W.box(x - r, x + r, y, y + .05, -1.52, -1.43, IRON)
    for s in (-1, 1):  # a wreath on each leaf, and scrolls round it
        q = (x + s * r / 2, (1.5 + c) / 2)
        for k in range(12):
            a = k * o.TAU / 12
            e = (q[0] + r * .27 * math.cos(a), q[1] + r * .27 * math.sin(a))
            W.plate(shapely.affinity.rotate(shapely.affinity.scale(shapely.Point(e).buffer(r * .085, quad_segs=2), .6, 1.3), math.degrees(a) + 20, origin=e), -1.36, -1.42, GILT)
        for i in (0, 1, 2):
            t = (x + s * r * (.2 + .3 * i), .75)
            W.plate(shapely.Point(t).buffer(.16, quad_segs=4).difference(shapely.Point(t).buffer(.11, quad_segs=4)), -1.38, -1.42, IRON if i % 2 else GILT)


def _upper(W: Wall, x0, x1, xs, z, fine, hoods, slots=17.75, high=19.2) -> None:
    """The two storeys behind the columns: tall windows, then lower ones, and slots for an attic under the architrave."""
    A, B, D = [(x, 1.25, SILL + .1, 10.4) for x in xs], [(x, 1.2, 13.2, 15.6) for x in xs], [(x, 1.1, slots, slots + .55) for x in xs]
    W.plate(shapely.box(x0, RUST, x1, high).difference(shapely.union_all([_box(*q) for q in A + B + D])), z, z - .45, BLANK)
    for q, h in zip(A, hoods):
        _window(W, *q, z=z, fine=fine, deep=.36, hood=h, bars=(2, 3), sill=False)
    for i, q in enumerate(B):
        _window(W, *q, z=z, fine=fine, deep=.36, hood="round" if hoods == ("flat", "gable", "flat") and i == 1 else "flat", bars=(3, 4))
    for q in D:
        _window(W, *q, z=z, fine=fine, deep=.36, frame=.16, bars=(3, 1))
    if fine:
        W.box(x0, x1, 12.25, 12.38, z, z + .06, TRIM)


def _wing(M, S, p, q, n, cap, top, fine, arch=None) -> None:
    """A stretch of the front between two pavilions, or an end of it: n bays with a fluted flat column between each two."""
    W = Wall(M, S, p, q)
    L, b = W.L, W.L / n
    xs = [b * (i + .5) for i in range(n)]
    _low_floor(W, 0, L, xs, fine, arch)
    _upper(W, 0, L, xs, -.85, fine, ["gable"] * n, slots=cap - 1.15, high=cap + .3)
    for i in range(n + 1):
        x = min(max(b * i, .62), L - .62)
        _pilaster(W, x, 1.15, SILL, cap, -.85, .3, fine, 7)
        W.box(x - .78, x + .78, RUST, SILL - .01, -.86, -.3, TRIM)
    _rail(W, 0, L, RUST + .01, SILL - RUST, -.12, [min(max(b * i, .85), L - .85) for i in range(n + 1)], 1.75, fine, .30)
    h, Y = top - cap, S.y
    line = _path(W, 0, L, -.55)
    o.entablature(M, line, Y + cap, h, 0, back=.4, fine=fine)
    if fine:
        U = [(k[0] + (q[1] - p[1]) / L * .55, k[1] - (q[0] - p[0]) / L * .55) for k in (p, q)]
        _teeth(M, S, U, cap + h * .70, cap + h * .775, h * .08, h * .2, .3, .55)
        _teeth(M, S, U, cap + h * .785, cap + h * .815, h * .14, h * .36, .7, .45)
    _rail(W, 0, L, top, 1.55, -.55, [min(max(b * i, .6), L - .6) for i in range(n + 1)], 1.25, fine, .36)


def _pavilion(M, S, v, a, inner, u, col, win, rise, attic, fine, centre) -> None:
    """The middle of the front, or one of its ends: two fluted columns before a hollow between broad piers, a gable, and an attic behind that."""
    F = Wall(M, S, (u, v - a), (u, v + a))
    c, L, Y, cap, top, back = a, 2 * a, S.y, 20.0, 22.5, 3.4
    if centre:
        gate, doors = _arch(c, 3.9, -1.5, 5.5), [(c + s * 3.72, 1.2, .0, 3.05) for s in (-1, 1)]
        F.plate(shapely.box(0, -1.5, L, .75).difference(shapely.union_all([gate, *[_box(*q) for q in doors]])), .1, -.5, BLANK)
        _rustic(F, 0, L, .75, RUST - .35, [gate, *[_box(*q) for q in doors]], fine)
        for q in doors:
            with wearing(M, SHEET=(K.METAL, "#33343a", 0)):
                F.flat(_box(*q), -.45, SHEET)
            if fine:
                for k in range(5):
                    e = q[0] - .5 + .25 * k
                    F.box(e - .018, e + .018, .02, 3.05, -.44, -.40, IRON)
                F.plate(shapely.Point(q[0], 1.9).buffer(.2).difference(shapely.Point(q[0], 1.9).buffer(.12)), -.36, -.40, GILT)
                for i in range(-1, 2):
                    e = q[0] + i * .52
                    F.plate(shapely.Polygon([(e - .22, 3.05), (e + .22, 3.05), (e + .22 + i * .12, 3.75 + (i == 0) * .15), (e - .22 + i * .12, 3.75 + (i == 0) * .15)]), .10, 0, BLANK)
                _wreath(F, q[0], 4.75, .62, .08)
        _gate(F, gate, c, 3.9, 5.5, fine)
        _floor_ledge(F, 0, L)
        w = 5.35  # the balcony
        F.box(c - w, c + w, RUST - .22, RUST + .02, 0, 1.75, TRIM)
        F.box(c - w - .08, c + w + .08, RUST - .1, RUST + .04, 0, 1.85, TRIM)
        for x in (-w + .35, -2.75, 2.75, w - .35):
            for k, (y, z) in enumerate(((.95, .5), (.7, 1.0), (.45, 1.5))):
                F.box(c + x - .22, c + x + .22, RUST - y, RUST - .2, 0, z, TRIM)
        R = Wall(M, S, (u - 1.55, v - w), (u - 1.55, v + w))
        _rail(R, 0, 2 * w, RUST + .03, 1.0, 0, [.35, 2.6, 2 * w - 2.6, 2 * w - .35], .7, fine, .28)
        for s in (-1, 1):
            T = Wall(M, S, (u + .3, v - w + .2), (u - 1.35, v - w + .2)) if s < 0 else Wall(M, S, (u - 1.35, v + w - .2), (u + .3, v + w - .2))
            _rail(T, 0, T.L, RUST + .03, 1.0, 0, (), .7, fine, .28)
        for x0, x1 in ((0, c - w), (c + w, L)):
            F.box(x0, x1, RUST, SILL - .02, -.6, -.05, TRIM)
    else:
        xs = [c + s * win for s in (-1, 0, 1)]
        _low_floor(F, 0, L, [xs[0], xs[2]], fine)
        x0, x1 = c - 2.35, c + 2.35  # a porch before the middle
        o_ = Wall(M, S, (u - 1.5, v - 2.35), (u - 1.5, v + 2.35))
        way = _box(2.35, 1.75, -1.5, 3.7)
        o_.plate(shapely.box(0, -1.5, 4.7, .75).difference(way), .08, -.5, BLANK)
        _rustic(o_, 0, 4.7, .75, 5.6, [way], fine, back=1.3)
        o_.flat(way, -1.3, SHEET)
        for p, q in (((u + .1, v - 2.35), (u - 1.5, v - 2.35)), ((u - 1.5, v + 2.35), (u + .1, v + 2.35))):
            T = Wall(M, S, p, q)
            T.plate(shapely.box(0, -1.5, T.L, .75), .08, -.1, BLANK)
            _rustic(T, 0, T.L, .75, 5.6, [], fine)
        o_.plate(_box(2.35, 2.5, -1.5, 4.1).difference(way), .14, 0, TRIM)
        o_.box(.75, 3.95, 4.1, 4.5, 0, .4, TRIM)
        for z, y0, y1, e in ((1.6, 5.6, 6.35, 0), (1.85, 6.35, RUST + .02, .2)):
            F.box(x0 - e, x1 + e, y0, y1, 0, z, TRIM)
        _rail(o_, 0, 4.7, RUST + .02, 1.0, -.1, [.35, 4.35], .7, fine, .28)
        for s in (-1, 1):
            T = Wall(M, S, (u + .3, v - 2.2), (u - 1.3, v - 2.2)) if s < 0 else Wall(M, S, (u - 1.3, v + 2.2), (u + .3, v + 2.2))
            _rail(T, 0, T.L, RUST + .02, 1.0, 0, (), .7, fine, .28)
            if fine:  # a lamp on each side of the way in
                q = o_.P(2.35 + s * 1.75, 4.25, .55)
                M.bar(o_.P(2.35 + s * 1.75, 3.9, .1), q, .06, .06, K.ROD, IRON)
                o.lathe(M, q[::2], [(.05, q[1]), (.16, q[1] + .1), (.22, q[1] + .6), (.08, q[1] + .78), (0, q[1] + .95)], 6, IRON, crease=.1)
        for x0, x1 in ((0, c - 2.5), (c + 2.5, L)):
            F.box(x0, x1, RUST, RUST + .2, -.6, -.0, TRIM)
            _rail(F, x0, x1, RUST + .02, 1.0, -.2, [x0 + .9 if x0 == 0 else x1 - .9], 1.8, fine, .28)
    # returns of the ground floor and of the piers
    for s in (-1, 1):
        if centre or (s < 0) != (v < 0):
            T = Wall(M, S, (2.6, v - a), (u, v - a)) if s < 0 else Wall(M, S, (u, v + a), (2.6, v + a))
            T.plate(shapely.box(0, -1.5, T.L, .75), .1, -.1, BLANK)
            _rustic(T, 0, T.L, .75, RUST - .35, [], fine)
            _floor_ledge(T, 0, T.L)
    f = u + .6
    B = Wall(M, S, (f + 1.55, v - inner), (f + 1.55, v + inner))
    _upper(B, 0, 2 * inner, [inner + s * win for s in (-1, 0, 1)], 0, fine, ("gable",) * 3 if centre else ("flat", "gable", "flat"), slots=18.35, high=cap + .3)
    P = Wall(M, S, (f, v - a + .15), (f, v + a - .15))
    W0 = a - .15 - inner
    for x0, x1 in ((0, W0), (P.L - W0, P.L)):
        P.plate(shapely.box(x0, RUST, x1, cap + .2), 0, -.3, BLANK)
        two = centre
        for x in ((x0 + .85, x1 - .85) if two else (((x0 + x1) / 2),)):
            _pilaster(P, x, 1.5 if two else 1.7, SILL, cap, 0, .32, fine)
        P.box(x0 - .02, x1 + .02, RUST, SILL - .01, 0, .55, TRIM)
        if two and fine:
            m = (x0 + x1) / 2
            g = shapely.box(m - .5, SILL + .6, m + .5, 16.2)
            P.plate(g.difference(g.buffer(-.09, join_style="mitre")), .07, 0, TRIM)
            _wreath(P, m, 17.1, .55, .05)
    for s in (-1, 1):
        # outer flank, and the cheek of the hollow
        T = Wall(M, S, (back + .3, v - a + .15), (f, v - a + .15)) if s < 0 else Wall(M, S, (f, v + a - .15), (back + .3, v + a - .15))
        if centre or (s < 0) != (v < 0):
            T.plate(shapely.box(0, RUST, T.L, cap + .2), 0, -.2, BLANK)
            _pilaster(T, .95 if s > 0 else T.L - .95, 1.3, SILL, cap, 0, .2, fine)
        T = Wall(M, S, (f, v - inner), (f + 1.6, v - inner)) if s < 0 else Wall(M, S, (f + 1.6, v + inner), (f, v + inner))
        T.plate(shapely.box(0, RUST, T.L, cap + .2), 0, 0, BLANK)
        q = S.w(f + .22, v + s * col)
        M.box(q, S.e, (.72, .72), Y + RUST, Y + SILL, TRIM)
        _column(M, q, Y + SILL, Y + cap, .57, P.d, fine, 24)
    e, w = f - .32, a - .15 + .25
    quad(M, [(*(q := S.w(*k))[:1], Y + cap + .012, q[1]) for k in ((e, v - w), (e, v + w), (f + 1.6, v + w), (f + 1.6, v - w))], (0, -1, 0), TRIM)
    path = [(back + .4 if centre or v > 0 else 23.2, v - w), (e, v - w), (e, v + w), (back + .4 if centre or v < 0 else 23.2, v + w)]
    if centre:
        _entablature(M, S, path, cap, top - cap, 0, fine, .72)
    else:
        path = path[1:] if v < 0 else path[:-1]
        _entablature(M, S, path, cap, top - cap, 0, fine, .72)
    H = top - cap
    o.pediment(M, S.w(e, v - w), S.w(e, v + w), Y + top, rise, 0, .5, ledge=H)
    k, wide = H * .34, w + H * .42
    G = Wall(M, S, (e, v - w), (e, v + w))
    if fine:
        _laurel(G, w, top + .25, rise * .62, centre)
    # behind the gable
    q = e + 1.9
    for s in (-1, 1):
        _slope(M, S, [((e, v + s * wide), top + k - .02), ((e, v), top + rise + k - .02), ((q, v), top + rise + k - .02), ((q, v + s * wide), top + k - .02)], LEVEL)
    deep = q + (7 if centre else 5.2)
    b = w - .3
    _block(M, S, q - .4, deep, v - b, v + b, top, attic - .4, BLANK)
    _block(M, S, q - .6, deep + .2, v - b - .2, v + b + .2, attic - .4, attic, TRIM)
    for s in (-1, 1):  # broader blocks at its corners
        m = v + s * (b - 1.7 if centre else b - 1.1)
        h = 1.9 if centre else 1.25
        _block(M, S, q - .75, deep - 1, m - h, m + h, top, attic + .05, BLANK)
        _block(M, S, q - .95, deep - .9, m - h - .18, m + h + .18, attic + .05, attic + .38, TRIM)
    if centre:
        p = S.w(q + 2.5, v)
        o.lathe(M, p, [(.09, Y + attic), (.05, Y + attic + 11), (.12, Y + attic + 11.05), (0, Y + attic + 11.3)], 8, TIMBER, crease=2)


def _wreath(W: Wall, x, y, r, z) -> None:
    """A ring of leaves on an oval shield."""
    W.plate(shapely.affinity.scale(shapely.Point(x, y).buffer(r * .6, quad_segs=6), .82, 1), z + .16, z - .1, TRIM)
    for k in range(14):
        a = k * o.TAU / 14
        c = (x + r * .82 * math.cos(a), y + r * math.sin(a))
        g = shapely.affinity.rotate(shapely.affinity.scale(shapely.Point(c).buffer(r * .24, quad_segs=2), .65, 1.25), math.degrees(a) + 25, origin=c)
        W.plate(g, z + .10 + .05 * (k % 2), z - .1, TRIM)


def _laurel(W: Wall, x, y, h, great) -> None:
    """What fills the gable: a round shield in leaves, and scrolls that run out into the corners."""
    _wreath(W, x, y + h * .5, h * .46, .06)
    for s in (-1, 1):
        for k in range(5):
            r = h * (.30 - .05 * k)
            c = (x + s * h * (.72 + .50 * k), y + r * 1.02)
            ring = shapely.Point(c).buffer(r, quad_segs=5).difference(shapely.Point(c[0] + s * r * .2, c[1] - r * .12).buffer(r * .62, quad_segs=5))
            W.plate(ring, .20 - .015 * k, 0, TRIM)
            W.plate(shapely.Point(c).buffer(r * .3, quad_segs=3), .24, 0, TRIM)


def _bow(M, S, fine) -> None:
    """The round middle of the garden front, columns and all, under a shallow dome."""
    c, Y, r = S.w(120.5, 1.0), S.y, 7.1
    a0 = math.atan2(S.e[1], S.e[0])
    for y0, y1 in ((-1, 6.2),):
        o.lathe(M, c, [(r + .4, Y + y0), (r + .4, Y + y1), (r + .6, Y + y1 + .1), (r + .6, Y + y1 + .4), (r - .5, Y + y1 + .42)], 36 if fine else 12, BLANK, crease=.4)
    o.lathe(M, c, [(r - .7, Y + 6.5), (r - .7, Y + 17.4)], 36 if fine else 12, BLANK)
    o.lathe(M, c, [(r - .8, Y + 16.9), (r + .3, Y + 16.9), (r + .3, Y + 18.4), (r + 1.0, Y + 18.7), (r + 1.0, Y + 19.0), (r - .1, Y + 19.05), (r - .1, Y + 20.6), (r - .6, Y + 20.7)], 36 if fine else 12, TRIM, crease=.4)
    with wearing(M, SHEET=(K.METAL, "#7d8483", 0)):
        o.lathe(M, c, [((r - .6) * math.cos(t), Y + 20.7 + 3.4 * math.sin(t)) for t in np.linspace(0, 1.57, 9)], 36 if fine else 12, SHEET, crease=1)
    for k in range(-3, 4):
        a = a0 + k * .44
        f = (math.cos(a), math.sin(a))
        if fine:
            for y0, y1 in ((1.0, 4.6), (7.4, 11.4), (13.0, 15.4)):
                q = r - .72 if y0 > 6 else r + .38
                o.opening(M, (c[0] + f[0] * q, c[1] + f[1] * q), (f[1], -f[0]), 0, 1.35, Y + y0, Y + y1, 0, GLASS, frame=.18, proud=.16)
        if k < 3:
            b = a + .22
            o.column(M, (c[0] + math.cos(b) * (r - .1), c[1] + math.sin(b) * (r - .1)), Y + 6.6, Y + 16.9, .5, d=(-math.sin(b), math.cos(b)), sides=14, fine=fine, leaves=False)


def _court_portico(M, S, fine) -> None:
    """The way in across the court: columns in two storeys under a gable."""
    u0, u1, h, Y = 77.4, 88.5, 8.3, S.y
    W = Wall(M, S, (u0 + 2.2, .5 - h), (u0 + 2.2, .5 + h))
    xs = [W.L * (i + .5) / 5 for i in range(5)]
    low, up = [(x, 1.6, .3, 4.6) for x in xs], [(x, 1.4, 7.6, 11.6) for x in xs]
    W.plate(shapely.box(0, -1, W.L, 17).difference(shapely.union_all([_box(*q) for q in low + up])), 0, -.4, BLANK)
    for q in low + up:
        _window(W, *q, fine=fine, deep=.36)
    for p, q in (((u1, .5 - h), (u0, .5 - h)), ((u0, .5 + h), (u1, .5 + h))):
        T = Wall(M, S, p, q)
        T.flat(shapely.box(0 if p[0] == u1 else 2.2, -1, u1 - u0 - (2.2 if p[0] == u1 else 0), 17), 0, BLANK)
    _block(M, S, u0 - .1, u0 + 2.4, .5 - h, .5 + h, 5.6, 6.5, TRIM)
    for i in range(6):
        x = .8 + (W.L - 1.6) * i / 5
        for y0, y1, r in ((0, 5.6, .42), (6.5, 14.8, .5)):
            o.column(M, W.P(x, 0, 1.5)[::2], Y + y0, Y + y1, r, "corinthian" if y0 else "doric", W.d, 16 if fine else 6, fine=fine, leaves=False)
    path = [(u1, .3 - h), (u0 + .2, .3 - h), (u0 + .2, .7 + h), (u1, .7 + h)]
    _entablature(M, S, path, 14.8, 2.0, 0, fine, .7)
    quad(M, [(*(q := S.w(*k))[:1], Y + 14.81, q[1]) for k in ((u0 + .2, .5 - h), (u0 + .2, .5 + h), (u0 + 2.4, .5 + h), (u0 + 2.4, .5 - h))], (0, -1, 0), TRIM)
    o.pediment(M, S.w(u0 + .2, .3 - h), S.w(u0 + .2, .7 + h), Y + 16.8, 2.9, 0, .5, ledge=2.0)
    for s in (-1, 1):
        _slope(M, S, [((u0 + .2, .5 + s * (h + 1)), 17.45), ((u0 + .2, .5), 20.35), ((u1 + 1, .5), 20.35), ((u1 + 1, .5 + s * (h + 1)), 17.45)], LEVEL)


def raise_(M, S, fine: bool) -> None:
    {"Nelson": _nelson, "Nation": _gallery, "Buckin": _palace}[S.style["name"][:6]](M, S, fine)

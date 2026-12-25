"""Three buildings that stand round the corner of one square in Venice: the basilica of Saint Mark with its five domes of lead, its bell tower of
brick, and the palace of the Doges, a wall of pink and white marble that rests on two storeys of open arches. Plans are the map's outlines, heights the known ones."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, Wall, _slope, cusped, foils, leaf, quad, wearing
from ..gothic import saint as _figure

ROWS = [
    dict(name="St Mark's Basilica", at=(45.4346, 12.3397), front=(45.434448334, 12.339339928), way=73.3),
    dict(name="St Mark's Campanile", at=(45.4340, 12.3390), front=(45.434018245, 12.338969322), way=70.5),
    dict(name="Doge's Palace", at=(45.4337, 12.3404), front=(45.433591758, 12.340469650), way=-15.732),
]

CHURCH = [(3.6, -25.2), (31.2, -25.2), (33.2, -31.9), (50.4, -31.9), (50.4, -34.1), (59.3, -31.6), (61.7, -31.3), (61.7, -24.9), (58.9, -24.9), (58.9, -15), (81.3, -14.7), (81.6, -12.7), (86, -12.5), (86, -10.6), (89.4, -10.6),
          (89.3, -1.3), (78, -1.1), (78, 2.2), (77.2, 4.7), (75.5, 6.8), (75.3, 15.8), (59.3, 15.7), (59.2, 21.1), (60.2, 24.8), (60.2, 31.9), (27.5, 31.4), (21.6, 31.9), (21.6, 23.9), (3.6, 23.9)]
WALK = 4.7  # how deep the walks behind the palace's arcades are
PALACE = [(WALK, -36.9 + WALK), (WALK, 36.8), (20.5, 36.8), (20.5, 38.6), (63.9, 39.6), (101.8, 41.3), (141.9, 42.9), (142.5, 40), (136.7, 39.9), (136.3, 26.4), (127.6, 26.6), (127.7, 30), (118.5, 29.9), (118.6, 31.7), (110, 31.7),
          (110.1, 16.4), (101, 16.4), (100.9, .2), (95.5, .2), (94.6, 1.2), (94.6, 16.4), (76.4, 16.1), (26.5, 15.8), (26.3, -19.2), (76, -18.7), (76, .3), (84.5, .3), (84.7, -31.3), (77.2, -31.3), (77.2, -36.9 + WALK)]

WHITE, LEAD, BRICK, MORTAR = "#d9d3c6", "#99a2a6", "#b4664a", "#d0b096"
GREEN, PURPLE, GRAY, CREAM, PALE = "#5f7365", "#5e4040", "#a9aba7", "#cdbd9e", "#d6d1c6"  # what the columns were brought from the east in
GOLD, BRIGHT = "#a97a30", "#c39d48"


def ground(name: str) -> list:
    return {"St Mark's Basilica": CHURCH, "Doge's Palace": PALACE}.get(name) or [(.3, -6.2), (.3, 6.3), (12.3, 6.3), (12.3, -6.2)]


def wear(name: str) -> dict:
    w = {BLANK: (K.MARBLE, "#c9c7c0", 1.1), TRIM: (K.STONE, WHITE, 5.1), GLASS: (K.PANE, "#2b3238", 0), PITCHED: (K.METAL, LEAD, 0), LEVEL: (K.STONE, "#b9b2a4", .9), SHEET: (K.METAL, "#1b1a19", 0),
         TIMBER: (K.WOOD, "#46352a", .3), IRON: (K.METAL, "#3a3029", 0), GILT: (K.GOLD, "#d2a23c", 0)}
    if name.endswith("Campanile"):
        w[BLANK] = (K.BRICK, BRICK, 0)
    if name.startswith("Doge"):
        w |= {BLANK: (K.STONE, "#cfc8ba", .5), TRIM: (K.MARBLE, "#dad4c8", 2.3), PITCHED: (K.METAL, "#a9aeb0", 0)}
    return w


# ------------------------------------------------------------------------------------------------ tools of all three

def _dyed(M, n: int, colour: str) -> None:
    """All corners since the n-th are of this colour. (The page takes dark marble for red sandstone: what is not pale is laid as paint, smooth and true to its colour.)"""
    M.C[n:] = [colour] * (len(M.C) - n)
    if int(colour[3:5], 16) < 200:
        M.S[n:] = [K.PLASTER if q == K.MARBLE else q for q in M.S[n:]]


def saint(M, *q) -> None:
    """Somebody in stone, on whom rain and smoke have drawn, whatever the walls are of."""
    with wearing(M, **({} if (M.wear[TRIM][0] == K.GOLD) else dict(TRIM=(K.STONE, "#d3cdbf", 5.1)))):
        _figure(M, *q)


def _slabs(W: Wall, g, z, wide=1.25, high=2.3, hues=("#a7aaa6", "#b8b6ae", "#c4b7a3", "#9fa7a2", "#b3aca3"), seed=0) -> None:
    """Thin slabs of veined marble laid over the brick, each from its own block: where `g` is wall and nothing else."""
    if not getattr(W.M, "fine", True):
        return
    x0, y0, x1, y1 = g.bounds
    n, m = max(1, round((x1 - x0) / wide)), max(1, round((y1 - y0) / high))
    a, b = (x1 - x0) / n, (y1 - y0) / m
    for i in range(n):
        for j in range(m):
            q = g.intersection(shapely.box(x0 + a * i + .05, y0 + b * j + .05, x0 + a * (i + 1) - .05, y0 + b * (j + 1) - .05))
            if q.area > .15:
                k = len(W.M.C)
                W.flat(q, z, BLANK)
                _dyed(W.M, k, hues[(min(i, n - 1 - i) * 2 + j * 3 + seed) % len(hues)])


def _climb(flame, x):
    """The right half of a gable's edge from its foot to its tip: how long it is, and where one stands t metres up it, (across, height)."""
    q = np.asarray(flame.exterior.coords)[:-1]
    q = q[q[:, 0] > x + .02]
    q = q[np.argsort(q[:, 1])]
    L = np.cumsum([0, *np.hypot(*np.diff(q, axis=0).T)])
    return L[-1], lambda t: (float(np.interp(t, L, q[:, 0])), float(np.interp(t, L, q[:, 1])))


def _half(x, y, r, n=14):
    """Half a disc that stands on y."""
    return shapely.Polygon([(x + r * math.cos(a), y + r * math.sin(a)) for a in np.linspace(0, math.pi, 2 * n + 1)])


def _arched(x, w, y0, y1, n=10):
    return shapely.union_all([shapely.box(x - w / 2, y0, x + w / 2, y1 - w / 2 + .01), _half(x, y1 - w / 2, w / 2, n)])


def _pointed(x, w, y0, spring, rise, n=9):
    """An opening whose head is two arcs that meet in a point."""
    h = w / 2
    r = (h * h + rise * rise) / (2 * h)
    a = np.linspace(0, math.asin(min(rise / r, 1)), n)
    R = [(x + h - r + r * math.cos(t), spring + r * math.sin(t)) for t in a]
    return shapely.Polygon([(x - h, y0), (x + h, y0), *R, *[(2 * x - q, y) for q, y in R[-2::-1]]])


def _ogee(x, y, r, tip, turn=54, n=9):
    """The outline of a gable like a flame: a round arch that turns outward and runs up into a point."""
    a = math.radians(turn)
    p, t = np.array([r * math.cos(a), r * math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
    c, e = p + t * (p[0] * .62 / math.sin(a)), np.array([0, tip - y])
    q = [(r * math.cos(k), r * math.sin(k)) for k in np.linspace(0, a, n)] + [tuple(p * (1 - k) ** 2 + 2 * c * k * (1 - k) + e * k * k) for k in np.linspace(0, 1, n)[1:]]
    return shapely.Polygon([(x + u, y + v) for u, v in q] + [(x - u, y + v) for u, v in q[-2::-1]])


def _ring(x, y, r0, r1, n=16):
    return _half(x, y, r1, n).difference(shapely.Point(x, y).buffer(r0, quad_segs=n))


def _col(M, c, y0, y1, r, hue=None, fine=True, base=True, cap=None, sides=None):
    """A column with a rolled foot and a basket of leaves on top, plain enough for two hundred of them. Its shaft may be of another marble."""
    H = cap or r * 2.5
    n = sides or (12 if fine else 6)
    f = r * .9 if base else 0
    if base:
        if fine:
            M.box(c, (1, 0), (r * 1.4, r * 1.4), y0, y0 + f * .4, TRIM)
            o.lathe(M, c, [(r * 1.38, y0 + f * .4), (r * 1.38, y0 + f * .62), (r * 1.12, y0 + f * .75), (r * 1.2, y0 + f * .9), (r, y0 + f)], n, TRIM, crease=1.2)
        else:
            M.box(c, (1, 0), (r * 1.3, r * 1.3), y0, y0 + f, TRIM)
    k = len(M.C)
    o.lathe(M, c, [(r, y0 + f), (r * .97, (y0 + y1) / 2), (r * .86, y1 - H)] if fine else [(r, y0 + f), (r * .88, y1 - H)], n, TRIM)
    if hue:
        M.S[k:] = [K.MARBLE] * (len(M.S) - k)
        M.G[k:] = [2.3] * (len(M.G) - k)
        _dyed(M, k, hue)
    if fine:
        o.lathe(M, c, [(r * .98, y1 - H), (r * .98, y1 - H * .93), (r * 1.0, y1 - H * .88), (r * 1.32, y1 - H * .55), (r * 1.08, y1 - H * .5), (r * 1.62, y1 - H * .2)], 16, TRIM, crease=.5, lobes=8, depth=.2)
    else:
        o.lathe(M, c, [(r * .9, y1 - H), (r * 1.5, y1 - H * .2)], n, TRIM)
    M.box(c, (1, 0), (r * 1.55, r * 1.55), y1 - H * .2, y1, TRIM, under=True)


def _rail(W: Wall, x0, x1, y, z=0.0, h=1.05, step=.34, fine=True, posts=2.6):
    """A rail on little columns between posts."""
    W.box(x0, x1, y, y + h * .13, z - .16, z + .16, TRIM)
    W.box(x0, x1, y + h * .84, y + h, z - .17, z + .17, TRIM)
    if not fine:
        W.box(x0, x1, y, y + h * .9, z - .06, z + .06, TRIM)
        W.box(x0, x1, y, y + h * .9, z + .05, z - .06, TRIM)
        return
    k = max(1, round((x1 - x0) / posts))
    for i in range(k + 1):
        x = x0 + (x1 - x0) * i / k
        W.M.box(W.P(x, 0, z)[::2], W.d, (.17, .19), W.S.y + y, W.S.y + y + h * 1.06, TRIM)
        o.lathe(W.M, W.P(x, 0, z)[::2], [(.10, W.S.y + y + h * 1.06), (.16, W.S.y + y + h * 1.18), (0, W.S.y + y + h * 1.34)], 6, TRIM, crease=2)
    n = max(1, round((x1 - x0) / step))
    for i in range(n):
        x = x0 + (x1 - x0) * (i + .5) / n
        o.lathe(W.M, W.P(x, 0, z)[::2], [(.055, W.S.y + y + h * .13), (.085, W.S.y + y + h * .35), (.05, W.S.y + y + h * .62), (.09, W.S.y + y + h * .84)], 6, TRIM, crease=2)


def _tube(M, P, R, kind=TRIM, sides=10, squash=1.0):
    """A limb: rings of radius R about the points P, closed at its ends."""
    P, R = np.asarray(P, float), np.asarray(R, float)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    flat = np.array([-T[:, 2], 0 * T[:, 0], T[:, 0]]).T
    side = flat if np.linalg.norm(flat.sum(0)) > .3 * len(P) else np.tile([M.across[0], 0, M.across[1]], (len(P), 1))
    side = side / np.linalg.norm(side, axis=1)[:, None]
    up = np.cross(side, T)
    a = np.linspace(0, 2 * math.pi, sides + 1)
    N = side[:, None] * np.cos(a)[None, :, None] + up[:, None] * np.sin(a)[None, :, None]
    Q = P[:, None] + side[:, None] * (np.cos(a) * squash)[None, :, None] * R[:, None, None] + up[:, None] * np.sin(a)[None, :, None] * R[:, None, None]
    g = np.cross(Q[1, 0] - Q[0, 0], Q[0, 1] - Q[0, 0]) @ N[0, 0]
    o.sheet(M, *((Q, N) if g > 0 else (Q[:, ::-1], N[:, ::-1])), kind)


def _horse(M, S, u, v, y, h, look=0.0) -> None:
    """One of the four of gilded copper that came from Constantinople: it steps out with one foot up, its neck arched, its head turned to its fellow."""
    f, s = -S.e, np.array([S.e[1], -S.e[0]])
    c, M.across = np.array(S.w(u, v)), (float(s[0]), float(s[1]))
    Q = lambda q: [(*(p := c + f * a * h + s * b * h)[:1], S.y + y + t * h, p[1]) for a, b, t in q]
    _tube(M, Q([(-.42, 0, .55), (-.40, 0, .58), (-.30, 0, .60), (-.12, 0, .575), (.08, 0, .58), (.24, 0, .61), (.33, 0, .62), (.36, 0, .62)]), np.array([.02, .09, .155, .14, .145, .165, .12, .02]) * h, IRON, 12, .86)
    _tube(M, Q([(.20, 0, .64), (.30, look * .02, .78), (.36, look * .05, .90), (.40, look * .09, .98), (.42, look * .1, 1.0)]), np.array([.15, .115, .085, .065, .02]) * h, IRON, 10, .62)
    _tube(M, Q([(.35, look * .06, 1.0), (.41, look * .10, .97), (.50, look * .15, .88), (.565, look * .18, .81), (.58, look * .19, .80)]), np.array([.02, .066, .052, .042, .01]) * h, IRON, 8, .75)
    for b in (-.03, .03):
        _tube(M, Q([(.37, look * .07 + b, 1.01), (.37, look * .07 + b, 1.045), (.375, look * .07 + b, 1.085)]), np.array([.022, .018, .003]) * h, IRON, 5)
    legs = [((-.30, .08), [(0, .56), (.02, .40), (-.06, .27), (-.05, .12), (-.03, .02), (-.01, 0)]), ((-.27, -.08), [(0, .56), (.06, .40), (0, .27), (.03, .12), (.06, .02), (.08, 0)]),
            ((.26, -.08), [(0, .56), (.01, .40), (.01, .27), (.0, .12), (.01, .02), (.03, 0)]), ((.27, .08), [(0, .56), (.09, .44), (.17, .36), (.14, .24), (.10, .15), (.12, .13)])]
    for (a, b), q in legs:
        _tube(M, Q([(a + i, b, t) for i, t in q]), np.array([.085, .055, .036, .026, .034, .034]) * h, IRON, 7)
    _tube(M, Q([(-.41, 0, .66), (-.50, 0, .60), (-.53, 0, .45), (-.51, 0, .28)]), np.array([.03, .045, .05, .008]) * h, IRON, 6)


ROBES = ["#4a6288", "#94483e", "#bfb394", "#66784f", "#75606f", "#a87648", "#c9bfa4", "#5a7480"]


def _story(seed: int, gold: str):
    """What a mosaic shows: people in robes before gold, on a strip of ground. f(x, y), both arrays, x from -1 to 1 and y from 0 to 1, gives colours."""
    r = np.random.default_rng(seed)
    many = int(r.integers(5, 7))
    folk = [((i + .5) / many * 1.8 - .9 + r.uniform(-.04, .04), r.uniform(.56, .70), *r.choice(len(ROBES), 2, replace=False)) for i in range(many)]
    folk = sorted(((x, t * (1.25 if abs(x) < .2 else 1) * math.sqrt(max(1 - (abs(x) * .97) ** 2, .1)) ** .8, a, b) for x, t, a, b in folk), key=lambda q: -abs(q[0]))

    def f(x, y):
        k = np.full(np.shape(x), gold, dtype=object)
        k[(np.sin(x * 23 + 3 * np.sin(y * 17)) > .86)] = _mix(gold, "#6b4a1e", .22)
        k[y < .10 + .03 * np.sin(x * 9 + seed)] = "#6f7348"
        k[y < .045] = "#7d6a4a"
        for x0, t, a, b in folk:
            u, w = (x - x0) / .155, y / t
            k[(np.hypot(x - x0, y - t * 1.07) < .10)] = _mix(gold, "#fff2c0", .25)
            on = (np.abs(u) < 1.0 - .42 * np.clip(w, 0, 1) ** 2) & (w < 1) & (w > .06)
            k[on] = ROBES[a]
            k[on & (np.sin(u * 5 + w * 3) > .70)] = _mix(ROBES[a], "#1c1a20", .28)
            k[on & (u + .8 * w > .50)] = ROBES[b]
            k[on & (u + .8 * w > .50) & (np.sin(u * 6 - w * 5 + 1) > .75)] = _mix(ROBES[b], "#1c1a20", .25)
            k[np.hypot(x - x0, y - t * 1.06) < .056] = "#c39a78"
        return k
    return f


def _mix(a: str, b: str, k: float) -> str:
    return "#" + "".join(f"{round(int(a[i:i + 2], 16) * (1 - k) + int(b[i:i + 2], 16) * k):02x}" for i in (1, 3, 5))


def _mosaic(W: Wall, x, y, r, z, seed, gold=BRIGHT, cell=.13, high=1.0, wide=None) -> None:
    """A picture in half a disc, laid in small coloured squares; those of one colour in a row are one. `wide`: how far across the picture goes beyond the disc's own."""
    n = max(4, round(r * high / cell))
    m = 2 * round(r / cell)
    f, dy, wide = _story(seed, gold), r * high / n, wide or r
    X = (np.arange(m) + .5) / m * 2 * r - r
    with wearing(W.M, BLANK=(K.PLASTER, gold, 0)):
        for j in range(n):
            h0, h1 = (r * math.sqrt(max(1 - (k / n) ** 2, 0)) for k in (j, j + 1))
            row = f(X / wide, np.full(m, (j + .5) / n * r / wide))
            cut = [0, *(np.flatnonzero(row[1:] != row[:-1]) + 1), m]
            for a, b in zip(cut, cut[1:]):
                p, q = a / m * 2 * r - r, b / m * 2 * r - r
                if p >= h0 or q <= -h0:
                    continue
                k = len(W.M.C)
                c = lambda v, h: x + min(max(v, -h), h)
                quad(W.M, [W.P(c(p, h0), y + j * dy, z), W.P(c(q, h0), y + j * dy, z), W.P(c(q, h1), y + (j + 1) * dy, z), W.P(c(p, h1), y + (j + 1) * dy, z)], W.face, BLANK)
                _dyed(W.M, k, row[a])


# ------------------------------------------------------------------------------------------------ the basilica

DEEP, TIER, SPRING, TERRACE = 3.1, 5.6, 9.7, 13.9  # how far the portals go in; the ledges on the two orders of columns; the terrace
LEFT, RIGHT = -25.3, 24.0  # the ends of the front
PORTALS = [(-19.0, 6.9), (-11.1, 6.5), (-.35, 10.0), (10.3, 6.6), (18.05, 6.5)]
NOOKS = [(-23.85, 1.7), (22.65, 1.7)]  # small open arches at the corners
DOMES = [(27.3, .4, 7.3), (46.2, .2, 7.4), (64.1, .9, 7.3), (46.2, -19.6, 6.6), (46.4, 20.4, 6.4)]


def _jamb(x, w, b, z0, inset=0.0, n=8):
    """The plan of a portal's side, from the wall's face round to its back: points (x, z)."""
    a = w / 2 - b
    return [(x + b + (a - inset) * math.cos(t), z0 - (DEEP - .4 - inset) * math.sin(t)) for t in np.linspace(0, math.pi / 2, n)]


def _path(W, q):
    return [W.P(x, 0, z)[::2] for x, z in q]


def _porch(W: Wall, x, w, kind, seed, fine) -> None:
    """One of the five: walls that curve in, before them two orders of marble columns, a half dome of gold mosaic, and the door far back in the shade."""
    M, S = W.M, W.S
    b, R, z0, back = w * .29, w / 2, -.5, -DEEP
    left = [(2 * x - p, z) for p, z in _jamb(x, w, b, z0)]
    plan = [*left, *_jamb(x, w, b, z0)[::-1]]  # from left to right, as one sees it: hollow
    with wearing(M, BLANK=(K.MARBLE, "#c8c5bd", 1.3)):
        for (p, z), (q, t) in zip(plan, plan[1:]):
            if abs(z - t) < 1e-6 and z < back + .3:
                continue
            n = np.array([-(t - z), q - p])
            quad(M, [W.P(p, S.low, z), W.P(q, S.low, t), W.P(q, SPRING, t), W.P(p, SPRING, z)], (W.d[0] * n[0] + W.n[0] * n[1], 0, W.d[1] * n[0] + W.n[1] * n[1]), BLANK)
    hues = {0: [PALE, GRAY, PALE, PURPLE, GRAY], 1: [GREEN, GRAY, GREEN, GREEN, PALE], 2: [PALE, GRAY, PURPLE, GREEN, GRAY, PALE]}[kind]
    for low, high, r, out in ((.0, TIER - .45, .27, .42), (TIER, SPRING - .4, .22, .36)):
        side = _jamb(x, w, b, z0 + .05, out, 40)
        L = np.cumsum([0, *(math.dist(p, q) for p, q in zip(side, side[1:]))])
        k = max(3, round(L[-1] / (.72 if fine else 1.2)))
        for i in range(k):
            px, pz = (float(np.interp((i + .35) * L[-1] / k, L, [q[j] for q in side])) for j in (0, 1))
            for m in (1, -1):
                _col(M, W.P(x + m * (px - x), 0, pz)[::2], S.y + low, S.y + high, r, hues[(i + (low > 1) * 2) % len(hues)], fine)
        inner = [*[(2 * x - p, z) for p, z in _jamb(x, w, b, z0, .0)], *_jamb(x, w, b, z0, .0)[::-1]]
        o.moulding(M, _path(W, inner), [(0, S.y + high), (.62, S.y + high), (.62, S.y + high + .12), (.74, S.y + high + .3), (.74, S.y + high + .42), (0, S.y + high + .44)], ends=False)
    # the half dome: ever smaller arches one behind the other, and a flat piece at its back
    f, m, n = _story(seed, GOLD), (96 if fine else 14), (20 if fine else 4)
    X = lambda k: b + (R - b) * math.sqrt(max(1 - k * k, 0))
    Y = lambda k: R * (.58 + .42 * math.sqrt(max(1 - k * k, 0)))
    ks = np.sin(np.linspace(0, math.pi / 2, n + 1))
    A = np.linspace(0, math.pi, m + 1)
    with wearing(M, BLANK=(K.PLASTER, GOLD, 0)):
        for k0, k1 in zip(ks, ks[1:]):
            px = np.array([(X(k0) + X(k1)) / 2 * math.cos(a) for a in (A[1:] + A[:-1]) / 2]) / R
            py = np.array([(Y(k0) + Y(k1)) / 2 * math.sin(a) for a in (A[1:] + A[:-1]) / 2]) / R
            hue = f(px, py)
            for i in range(m):
                c = len(M.C)
                q = [(x + X(k) * math.cos(a), SPRING + Y(k) * math.sin(a), z0 - (DEEP - .4) * k) for k, a in ((k0, A[i]), (k0, A[i + 1]), (k1, A[i + 1]), (k1, A[i]))]
                g = np.array(W.P(x, SPRING, z0 + 1)) - np.array(W.P(*q[0]))
                quad(M, [W.P(*p) for p in q], tuple(g), BLANK)
                _dyed(M, c, hue[i])
    with wearing(M, BLANK=(K.PLASTER, GOLD, 0)):  # (nothing shows through the seam)
        W.flat(shapely.affinity.scale(_half(x, SPRING, b + .12, 10), 1, (Y(1) + .12) / (b + .12), origin=(x, SPRING)), back - .115, BLANK)
    if fine:
        _mosaic(W, x, SPRING, b, back - .08, seed, GOLD, .065, Y(1) / b, R)
    else:
        with wearing(M, BLANK=(K.PLASTER, GOLD, 0)):
            W.flat(shapely.affinity.scale(_half(x, SPRING, b, 6), 1, Y(1) / b, origin=(x, SPRING)), back - .08, BLANK)
    _way_in(W, x, b, kind, back + .1, fine)
    # its arch on the wall: carved bands, one before the other
    great = kind == 2
    for r0, r1, z in ((R, R + (.62 if great else .5), .22), (R + (.62 if great else .5), R + (1.15 if great else .85), .42 if great else .34)):
        W.plate(_ring(x, SPRING, r0, r1, 14 if fine else 6), z, -.02, TRIM)
    if fine:
        for a in np.linspace(.05, math.pi - .05, 44 if great else 26):  # leaves in the outer band
            for r1, z in ((R + (.88 if great else .67), .42 if great else .34),):
                c = W.P(x + r1 * math.cos(a), 0, z)[::2]
                o.lathe(M, c, [(.05, S.y + SPRING + r1 * math.sin(a) - .17), (.13, S.y + SPRING + r1 * math.sin(a)), (.02, S.y + SPRING + r1 * math.sin(a) + .17)], 5, TRIM, crease=3)


def _way_in(W: Wall, x, b, kind, z, fine) -> None:
    """The back wall of a portal: at the ends a tall window under an arch like a flame, next to the middle a door under a pointed window, in the middle the great door in rings."""
    M = W.M
    wall = shapely.box(x - b - .02, W.S.low, x + b + .02, SPRING)
    taken = [shapely.box(x - 3, 5, x + 3, 9), shapely.box(x - 2.7, 0, x + 2.7, 5.8)] if kind == 2 else [shapely.box(x - 1.35, 0, x + 1.35, 4.35), _arched(x, 3.1, 5.0, 9.15)] if kind else [
        shapely.box(x - 1.25, .7, x + 1.25, 4.5), shapely.box(x - 1.7, 5.7, x + 1.7, 9.4)]
    _slabs(W, shapely.box(x - b, .3, x + b, 9.2).difference(shapely.union_all(taken)), z + .025, .95, 1.8, seed=kind)
    if kind == 2:
        door, head = shapely.box(x - 1.45, 0, x + 1.45, 5.2), _half(x, 5.75, 1.6, 9)
        W.plate(wall.difference(door.union(head)), z, z - .8, BLANK)
        W.flat(door, z - .75, SHEET)
        with wearing(M, BLANK=(K.STONE, "#a8987c", 5.1)):
            W.flat(head, z - .3, BLANK)
        for r0, r1, out in ((1.6, 2.0, .15), (2.0, 2.5, .4), (2.5, 2.88, .62)):
            W.plate(_ring(x, 5.75, r0, r1, 10), z + out, z - .1, TRIM)
        W.box(x - 2.6, x + 2.6, 5.2, 5.72, z - .1, z + .5, TRIM)
        for s in (-1, 1):
            for i, hue in enumerate((PURPLE, GREEN)):
                _col(M, W.P(x + s * (1.75 + i * .55), 0, z + .25 + i * .15)[::2], W.S.y, W.S.y + 5.2, .2, hue, fine)
            W.box(x + s * .75 - .62, x + s * .75 + .62, .2, 5.0, z - .74, z - .66, TIMBER)
        return
    if kind == 1:
        door, light = shapely.box(x - 1.0, 0, x + 1.0, 3.9), _arched(x, 2.6, 5.3, 8.9)
        W.plate(wall.difference(door.union(light)), z, z - .6, BLANK)
        W.flat(door, z - .5, SHEET)
        W.flat(light, z - .5, GLASS)
        if fine:
            holes = [cusped(x + k * .82, .33, 5.35, 7.35) for k in (-1, 0, 1)] + [foils(x + k * .43, 7.75, .36, 4, math.pi / 4, 2) for k in (-1, 1)] + [foils(x, 8.4, .28, 4, math.pi / 4, 2)]
            W.plate(light.difference(shapely.union_all(holes)), z - .2, z - .42, TRIM)
        W.plate(light.buffer(.2).difference(light), z + .12, z - .05, TRIM)
        W.box(x - 1.3, x + 1.3, 3.9, 4.3, z - .1, z + .3, TRIM)
        return
    door, field = shapely.box(x - .95, 1.0, x + .95, 4.2), _ogee(x, 7.0, 1.35, 9.35)
    W.plate(wall.difference(door), z, z - .6, BLANK)
    W.flat(door, z - .5, SHEET)
    W.plate(door.buffer(.25, join_style="mitre").difference(door), z + .14, z - .05, TRIM)
    if fine:
        for t in np.linspace(-.7, .7, 5):
            W.box(x + t - .03, x + t + .03, 1.0, 4.2, z - .48, z - .4, IRON)
        for t in np.linspace(1.4, 3.9, 6):
            W.box(x - .95, x + .95, t - .03, t + .03, z - .48, z - .41, IRON)
    g = field.union(shapely.box(x - 1.35, 6.0, x + 1.35, 7.01))
    W.plate(g.buffer(.28).difference(g).intersection(shapely.box(x - 9, 6, x + 9, 99)), z + .2, z - .02, TRIM)
    with wearing(M, BLANK=(K.STONE, "#cbb489", 5.1)):
        W.plate(g, z + .05, z, BLANK)


def _pier(W: Wall, x, w, hues, fine, z=.0) -> None:
    """Columns in front of a pier between two arches, two storeys of them, each under a ledge that steps out over it."""
    k = max(1, round(w / .75))
    for low, high, r in ((0, TIER - .45, .28), (TIER, SPRING - .4, .23)):
        for i in range(k):
            _col(W.M, W.P(x - w / 2 + w * (i + .5) / k, 0, z + .42)[::2], W.S.y + low, W.S.y + high, r, hues[(i + (low > 0)) % len(hues)], fine)
        W.box(x - w / 2 - .12, x + w / 2 + .12, high, high + .26, z, z + .80, TRIM)
        W.box(x - w / 2 - .22, x + w / 2 + .22, high + .26, high + .46, z, z + .95, TRIM)


def _relief(W: Wall, x, y0, y1, w, fine) -> None:
    """A slab with a figure on it, in a frame."""
    g = shapely.box(x - w / 2, y0, x + w / 2, y1)
    W.plate(g.difference(g.buffer(-.13, join_style="mitre")), .12, 0, TRIM)
    if fine:
        saint(W.M, W.P(x, 0, .02)[::2], W.S.y + y0 + .15, (y1 - y0) * .84, W.n, int(x), "t")


def _nook(M, S, v, out, fine) -> None:
    """The open corner where the front turns: a small arch to each side, on columns, one storey over the other."""
    s = 1 if out > 0 else -1
    front = Wall(M, S, (0, LEFT), (0, RIGHT))
    side = Wall(M, S, (0, RIGHT), (3.63, RIGHT)) if s > 0 else Wall(M, S, (3.63, LEFT), (0, LEFT))
    for W, x in ((front, v - LEFT), (side, 1.75 if s > 0 else 1.85)):
        lo, hi = shapely.box(x - .85, 0, x + .85, TIER - .5), _arched(x, 1.7, TIER, 11.3, 8)
        if W is side:
            W.plate(shapely.box(0, S.low, W.L, TERRACE).difference(shapely.union_all([lo, hi])), 0, -.5, BLANK)
        W.plate(_ring(x, 11.3 - .85, .85, 1.2, 8), .16, 0, TRIM)
        W.box(x - 1.2, x + 1.2, TIER - .5, TIER - .02, -.5, .35, TRIM)
        for k in (-1, 1):
            _col(M, W.P(x + k * .62, 0, -.2)[::2], S.y + TIER, S.y + 10.3, .17, PURPLE, fine)
            _col(M, W.P(x + k * .62, 0, -.2)[::2], S.y, S.y + TIER - .5, .24, PALE if k > 0 else GRAY, fine)
    # what is inside: two walls, and floors between
    u, w0, w1 = 3.0, v - s * 1.15, v + s * 1.2
    back = Wall(M, S, (u, min(w0, w1) - .3), (u, max(w0, w1) + .3))
    back.plate(shapely.box(0, S.low, back.L, 12), 0, 0, BLANK)
    in_ = Wall(M, S, (.2, w0), (u, w0)) if s > 0 else Wall(M, S, (u, w0), (.2, w0))
    in_.plate(shapely.box(0, S.low, in_.L, 12), 0, 0, BLANK)
    for y, up in ((TIER - .25, 1), (TIER - .3, -1), (11.9, -1)):
        quad(M, [(*(q := S.w(a, b))[:1], S.y + y, q[1]) for a, b in ((.2, w0), (u, w0), (u, w1), (.2, w1))], (0, up, 0), LEVEL)


def _face(M, S, fine) -> None:
    """The lower half of the front."""
    W = Wall(M, S, (0, LEFT), (0, RIGHT))
    X = lambda v: v - LEFT
    holes = [shapely.box(X(v) - w / 2, -9, X(v) + w / 2, SPRING + .01).union(_half(X(v), SPRING, w / 2, 14 if fine else 6)) for v, w in PORTALS]
    holes += [h for v, w in NOOKS for h in (shapely.box(X(v) - w / 2, 0, X(v) + w / 2, TIER - .5), _arched(X(v), w, TIER, 11.3, 8))]
    top = shapely.box(0, S.low, W.L, TERRACE).union(_half(X(-.35), SPRING, 5.9, 14))
    W.plate(top.difference(shapely.union_all(holes)), 0, -.5, BLANK)
    free = shapely.box(.3, 10.0, W.L - .3, TERRACE - .8).difference(shapely.union_all([_half(X(v), SPRING, w / 2 + 1.25, 12) for v, w in PORTALS] + [_half(X(v), 10.4, 1.35, 8) for v, w in NOOKS] +
                                                                                    [shapely.box(X(v) - .8, 10, X(v) + .8, 13.2) for v in (-14.9, -6.62, 5.83, 14.2)]))
    _slabs(W, free, .022, .9, 1.4)
    for i, (v, w) in enumerate(PORTALS):
        _porch(W, X(v), w, (0, 1, 2, 1, 0)[i], 11 + i, fine)
    for v, w, hues in ((-14.9, 1.1, [PALE, GRAY]), (-6.62, 2.3, [PALE, GRAY, PALE]), (5.83, 2.1, [GRAY, PALE, PALE]), (14.2, 1.1, [PALE, GRAY]), (-22.75, .55, [GRAY]), (21.55, .55, [PALE])):
        _pier(W, X(v), w, hues, fine)
        if w > 1:
            _relief(W, X(v), 10.6 + (w > 2) * .4, 13.0, 1.0 + (w > 2) * .3, fine)
    for s, v in ((-1, LEFT), (1, RIGHT)):
        _nook(M, S, NOOKS[0 if s < 0 else 1][0], s, fine)
    # the terrace: a ledge on corbels, broken by the great arch, and a rail
    for a, b in ((LEFT, -.35 - 5.2), (-.35 + 5.2, RIGHT)):
        x0, x1 = X(a) - (.0 if a > LEFT else .7), X(b) + (.0 if b < RIGHT else .7)
        W.box(x0, x1, TERRACE - .35, TERRACE - .15, 0, .55, TRIM)
        W.box(x0, x1, TERRACE - .15, TERRACE + .06, 0, .85, TRIM)
        if fine:
            for x in np.arange(x0 + .3, x1, .75):
                W.box(x - .13, x + .13, TERRACE - .72, TERRACE - .35, 0, .45, TRIM, top=.2)
        _rail(W, x0 + .1, x1 - .1, TERRACE + .06, .55, 1.1, fine=fine)
    for a0, a1, b0, b1 in ((0, 6, LEFT, -3.3), (3.0, 6, -3.3, 2.6), (0, 6, 2.6, RIGHT)):  # (the great half dome stands up through it, under a lid)
        quad(M, [(*(q := S.w(a, b))[:1], S.y + TERRACE, q[1]) for a, b in ((a0, b0), (a0, b1), (a1, b1), (a1, b0))], (0, 1, 0), LEVEL)
    lid = [(.45, 2.6), (3.0, 2.6), (3.0, -3.3), (.45, -3.3)]
    for p, q in zip(lid, lid[1:]):
        quad(M, [(*(c := S.w(*g))[:1], S.y + y, c[1]) for g, y in ((p, TERRACE), (q, TERRACE), (q, 14.95), (p, 14.95))], (*(n := np.array(S.w(*p)) + S.w(*q) - 2 * np.array(S.w(1.7, -.35)))[:1], 0, n[1]), BLANK)
    M.level([S.w(*g) for g in lid], S.y + 14.95, LEVEL)
    hood = shapely.box(X(-.35) - 5.2, TERRACE, X(-.35) + 5.2, 17).intersection(_half(X(-.35), SPRING, 5.9, 14))
    B = Wall(M, S, (.5, RIGHT), (.5, LEFT))
    B.plate(shapely.transform(hood, lambda q: np.column_stack([B.L - q[:, 0], q[:, 1]])), .02, 0, BLANK)
    with wearing(M, IRON=(K.METAL, "#6b6146", 0)):
        for v, look in ((-3.3, -1), (-1.55, 1), (.85, -1), (2.6, 1)):
            c = S.w(1.5, v)
            for k in (.75, -.72):
                M.box(S.w(1.5 + k, v), S.e, (.28, .3), S.y + (14.9 if abs(v + .35) < 2.5 else TERRACE), S.y + 15.75, TRIM)
                M.box(S.w(1.5 + k, v), S.e, (.36, .4), S.y + 15.55, S.y + 15.8, TRIM, under=True)
            M.box(c, S.e, (1.1, .36), S.y + 15.8, S.y + 15.95, TRIM, under=True)
            _horse(M, S, 1.5, v, 15.95, 2.3, look)
            del M.across


# along the upper front: middle, the half round in it, its rim, where that springs, its tip
BAYS = [(-16.9, 2.95, 3.75, 19.2, 25.2), (-9.3, 2.95, 3.75, 19.2, 25.6), (0, 4.4, 5.55, 17.9, 27.6), (9.3, 2.95, 3.75, 19.2, 25.6), (16.9, 2.95, 3.75, 19.2, 25.2)]


def _gable(W: Wall, x, r, rim, y, tip, seed, fine, great=False) -> None:
    """A lunette of mosaic, or the great window, in carved bands under a gable like a flame, with leaves and saints climbing up it."""
    M, S = W.M, W.S
    disc, flame = _half(x, y, r, 14 if fine else 7), _ogee(x, y, rim, tip)
    W.plate(_ring(x, y, r, r + (rim - r) * .5, 14 if fine else 7), .18, -.02, TRIM)
    W.plate(_ring(x, y, r + (rim - r) * .5, rim, 14 if fine else 7), .36, -.02, TRIM)
    W.plate(flame.difference(flame.buffer(-.32)).intersection(shapely.box(x - 99, y + .5 * rim, x + 99, 99)), .62, -.75, TRIM)
    if great:
        W.flat(disc.union(shapely.box(x - 3.95, 14.95, x + 3.95, y + .01)), -.55, GLASS)
        for k in range(-5, 6):
            W.box(x + k * .7 - .04, x + k * .7 + .04, 15.0, y, -.54, -.40, IRON)
        for k in (15.6, 16.2, 16.8):
            W.box(x - 3.9, x + 3.9, k - .04, k + .04, -.54, -.41, IRON)
        W.box(x - r, x + r, y - .28, y + .02, -.5, .12, TRIM)
        for k in range(-6, 7):
            h = math.sqrt(1 - (k / 7) ** 2) * r
            t = .09 if k % 3 == 0 else .035
            W.box(x + k * r / 7 - t, x + k * r / 7 + t, y, y + h, -.54, -.38, IRON)
        for k in range(1, 9):
            h = math.sqrt(1 - (k / 9) ** 2) * r
            t = .08 if k % 3 == 0 else .035
            W.box(x - h, x + h, y + k * r / 9 - t, y + k * r / 9 + t, -.54, -.40, IRON)
        blue = flame.buffer(-.3).difference(_half(x, y, rim, 14)).intersection(shapely.box(x - 99, y + rim * .72, x + 99, 99))
        with wearing(M, BLANK=(K.PLASTER, "#2a4376", 0)):
            W.plate(blue, .12, -.02, BLANK)
        for i in range(90 if fine else 0):  # stars
            p = (x - rim + (i * 7 % 30 + .5 * (i // 30 % 2)) * rim / 15, y + rim * .74 + i // 3 * .16)
            if blue.buffer(-.12).contains(shapely.Point(p)):
                W.flat(shapely.Point(p).buffer(.075, quad_segs=1), .15, GILT)
        with wearing(M, TRIM=(K.GOLD, "#cf9a35", 0)):
            o.carved(M, "fl", W.P(x + .1, 0, .3)[::2], S.y + y + rim + .55, W.d, (1.9, 1.9, 1.9))
    else:
        W.flat(disc, -.45, BLANK)
        if fine:
            _mosaic(W, x, y, r - .02, -.40, seed, cell=.07)
        else:
            with wearing(M, BLANK=(K.PLASTER, BRIGHT, 0)):
                W.flat(disc, -.40, BLANK)
    if not fine:
        return
    long, way = _climb(flame, x)
    for t in np.linspace(long * .30, long * .95, 11 if great else 8):  # leaves curl out of the rim
        px, py = way(t)
        for s in (-1, 1):
            leaf(M, W.P(x + s * (px - x), 0, .1)[::2], S.y + py - .1, 1.15 if great else .95, W.d * s, .45)
    for i, t in enumerate(np.linspace(long * .42, long * .84, 3)):  # angels, gilded on the middle one
        px, py = way(t)
        for s in (-1, 1):
            c = W.P(x + s * (px - x), 0, -.15)[::2]
            o.lathe(M, c, [(.12, S.y + py - .3), (.3, S.y + py + .35), (.3, S.y + py + .42)], 6, TRIM)
            saint(M, c, S.y + py + .4, 1.55 if great else 1.05, W.n, i + (s > 0) * 3, "t")
            if great:
                for e in (-1, 1):
                    g = np.array(c) - W.n * .12
                    with wearing(M, TRIM=(K.GOLD, "#c99a3e", 0)):
                        o.pane(M, [(*(k := g + W.d * e * a)[:1], S.y + py + .4 + b, k[1]) for a, b in ((.08, .9), (.62, 1.75), (.5, 1.0), (.15, .6))], TRIM, tuple(np.insert(g - W.n, 1, 0)))
                        o.pane(M, [(*(k := g + W.d * e * a)[:1], S.y + py + .4 + b, k[1]) for a, b in ((.08, .9), (.62, 1.75), (.5, 1.0), (.15, .6))], TRIM, tuple(np.insert(g + W.n, 1, 0)))
    c = W.P(x, 0, -.1)[::2]
    o.lathe(M, c, [(.25, S.y + tip - .5), (.5, S.y + tip - .1), (.3, S.y + tip + .1), (.3, S.y + tip + .5), (.52, S.y + tip + .7), (.52, S.y + tip + .8)], 8, TRIM)
    saint(M, c, S.y + tip + .8, 2.5 if great else 2.0, W.n, seed, "f")


def _shrine(M, S, u, v, y, h, fine, w=.95, foot=2.0) -> None:
    """Between two gables: a shaft, a saint in a cage of four columns, and a steep spire of honey stone with a gilded vane."""
    c, d = S.w(u, v), S.e
    Y = S.y + y
    M.box(c, d, (w * .8, w * .8), Y - foot, Y, BLANK)
    M.box(c, d, (w, w), Y - .25, Y, TRIM, under=True)
    tall = h * .38
    for p in o.square(c, d, w * .72):
        o.lathe(M, p, [(.17, Y), (.12, Y + .15), (.12, Y + tall - .3), (.2, Y + tall)], 7 if fine else 5, TRIM)
    if fine:
        saint(M, c, Y + .1, tall * .82, -d, int(v * 7), "t")
        for k in range(4):  # little arches on the columns
            a = k * math.pi / 2
            f, s = d * math.cos(a) + np.array([-d[1], d[0]]) * math.sin(a), None
            p = np.array(c) + f * w * .8
            s = np.array([-f[1], f[0]])
            for e in (-1, 1):
                q = [p + s * e * w * t for t in (.95, .95, .1, .6)]
                o.pane(M, [(q[0][0], Y + tall - .5, q[0][1]), (q[1][0], Y + tall + .45, q[1][1]), (q[2][0], Y + tall + .45, q[2][1]), (q[3][0], Y + tall - .2, q[3][1])], TRIM, (c[0], Y + tall, c[1]))
    M.box(c, d, (w * .98, w * .98), Y + tall + .1, Y + tall + .4, TRIM, under=True)
    with wearing(M, BLANK=(K.STONE, "#c9ab78", .5)):
        o.tent(M, o.ngon(c, w * .92, 8, math.atan2(d[1], d[0]) + math.pi / 8), Y + tall + .4, (c[0], Y + h, c[1]), BLANK)
    if fine:
        for p in o.square(c, d, w * .85):
            o.lathe(M, p, [(.16, Y + tall + .4), (.14, Y + tall + .8), (0, Y + tall + 1.5)], 5, TRIM)
        o.lathe(M, c, [(.05, Y + h - .2), (.13, Y + h), (.03, Y + h + .15), (.025, Y + h + 1.0)], 5, GILT)
        M.box((c[0] + .15, c[1]), (1, 0), (.2, .02), Y + h + .7, Y + h + .95, GILT)


def _crown(M, S, fine) -> None:
    """The upper half of the front, behind the terrace: the great window, two lunettes on each side of it, shrines between."""
    u, m = 4.6, 21.5
    W = Wall(M, S, (u, -m - .35), (u, m - .35))
    g = shapely.union_all([shapely.box(0, TERRACE, W.L, 19.6)] + [_ogee(m + x, y, rim, tip) for x, r, rim, y, tip in BAYS])
    W.plate(g.difference(shapely.union_all([_half(m + x, y, r, 14 if fine else 7) for x, r, rim, y, tip in BAYS] + [shapely.box(m - 3.9, 15.0, m + 3.9, 17.91)])), 0, -.6, BLANK)
    B = Wall(M, S, (u + .7, m - .35), (u + .7, -m - .35))
    B.plate(g, .1, 0, BLANK)
    for i, (x, r, rim, y, tip) in enumerate(BAYS):
        _gable(W, m + x, r, rim, y, tip, 31 + i, fine, i == 2)
        if i != 2:
            _slabs(W, shapely.box(m + x - 3.3, TERRACE + .2, m + x + 3.3, 18.5).difference(shapely.union_all([_arched(m + x + k * 2.05, 1.5, TERRACE, 17.85, 6) for k in (-1, 0, 1)])), .022, 1.1, 1.5, seed=i)
            for k in (-1, 0, 1):  # below: a small lit arch between slabs of gray
                d = _arched(m + x + k * 2.05, 1.1 if k == 0 else .85, TERRACE + 1.6, 17.6, 6)
                W.plate(d.buffer(.16).difference(d), .1, 0, TRIM)
                W.flat(d, .03, SHEET if k == 0 else GLASS)
            W.box(m + x - 3.6, m + x + 3.6, 18.55, 18.85, 0, .4, TRIM)
            W.box(m + x - 3.7, m + x + 3.7, 18.85, 19.18, 0, .6, TRIM)
        for k in (-1, 1):
            _col(M, W.P(m + x + k * (rim - .35), 0, .35)[::2], S.y + TERRACE, S.y + (y if i == 2 else 18.55), .24, GREEN if i % 2 else PALE, fine)
            if i == 2:
                _col(M, W.P(m + x + k * (rim - .95), 0, .35)[::2], S.y + TERRACE, S.y + y, .24, PURPLE, fine)
                W.box(m + x + k * (rim - .6) - .75, m + x + k * (rim - .6) + .75, y - .02, y + .3, 0, .75, TRIM)
    for v, y, h, w in ((5.55, 23.0, 7.4, .85), (13.1, 22.0, 6.8, .85), (21.0, 20.8, 7.0, .95)):
        for s in (-1, 1):
            _shrine(M, S, u + .35, s * v - .35, y, h, fine, w, y - TERRACE if v > 20 else y - 19)


def _dome(M, S, u, v, r, fine) -> None:
    """A ring of brick with small windows, a cap of lead sheets on ribs, a lantern like a melon and a gilded cross with a ball on every arm."""
    c, y0, y1 = S.w(u, v), S.y + 25.2, S.y + 28.8
    n = 40 if fine else 18
    with wearing(M, BLANK=(K.BRICK, "#a4603f", 0), TRIM=(K.BRICK, "#b06d4a", 0)):
        o.drum(M, c, r - .35, y0, y1, 16 if fine else 8, fine)
    prof = [(r - .4, y1 - .3), (r + .3, y1 - .12), (r + .3, y1 + .06), (r, y1 + .2)]
    top = 11.3 * r / 7.3
    cap = [(r * a, y1 + .2 + top * b) for a, b in ((1, 0), (1.03, .10), (1.04, .20), (1.025, .32), (.98, .44), (.90, .56), (.78, .68), (.62, .80), (.44, .895), (.26, .965), (.16, 1))]
    o.lathe(M, c, prof, n, PITCHED)
    o.lathe(M, c, cap, n, PITCHED, crease=1.5)
    if fine:
        o.ribs(M, c, cap[:-1], 36, .055, PITCHED, proud=.07)
        for i in range(1, len(cap) - 2):  # the seams across
            k = len(M.C)
            o.lathe(M, c, [(cap[i][0] + .01, cap[i][1] - .05), (cap[i][0] + .05, cap[i][1]), (cap[i][0] - .02, cap[i][1] + .05)], n, PITCHED, crease=3)
            _dyed(M, k, "#8b9396")
    y, q = cap[-1][1], r * .17
    o.lathe(M, c, [(q * 1.1, y - .4), (q * 1.1, y + .15), (q * .7, y + .2), (q * .7, y + 1.5)], 12, SHEET)
    for a in range(8 if fine else 0):
        t = a * math.pi / 4
        o.lathe(M, (c[0] + q * math.cos(t), c[1] + q * math.sin(t)), [(.09, y + .1), (.08, y + 1.45)], 5, TRIM)
    o.lathe(M, c, [(q * 1.0, y + 1.35), (q * 1.45, y + 1.5), (q * 1.62, y + 1.95), (q * 1.5, y + 2.5), (q * 1.1, y + 3.0), (q * .5, y + 3.35), (q * .2, y + 3.6)], 48 if fine else 10, PITCHED, crease=1.4, lobes=12 if fine else 0, depth=.22)
    y += 3.5
    o.lathe(M, c, [(.2, y), (.12, y + .4), (.34, y + .8), (.3, y + 1.1), (.08, y + 1.4), (.06, y + 1.5)], 8, GILT, crease=2)
    M.box(c, S.e, (.045, .045), y + 1.4, y + 4.4, GILT)
    side = np.array([-S.e[1], S.e[0]])
    for h, w in ((2.0, .8), (2.9, 1.15), (3.7, .75)) if fine else ((2.9, 1.1),):
        for d in (S.e, side) if fine else (side,):
            M.box(c, d, (w, .04), y + h - .04, y + h + .04, GILT, under=True)
            for e in (-1, 1) if fine else ():
                p = np.array(c) + d * e * w
                o.lathe(M, p, [(0, y + h - .15), (.15, y + h), (0, y + h + .15)], 6, GILT, crease=3)
    if fine:
        o.lathe(M, c, [(0, y + 4.3), (.17, y + 4.47), (0, y + 4.64)], 6, GILT, crease=3)


def _block(M, S, u0, u1, v0, v1, y0, y1, kind=BLANK, lid=PITCHED) -> None:
    M.box(S.w((u0 + u1) / 2, (v0 + v1) / 2), S.e, ((u1 - u0) / 2, (v1 - v0) / 2), S.y + y0, S.y + y1, kind, top=lid)


def _vault(M, S, u, v, way, r, long, y, fine, lit=3) -> None:
    """The end of an arm: a wall of brick under a round gable with windows in it, and a barrel of lead behind it."""
    d = np.array(way, float)
    s = np.array([-d[1], d[0]])
    p, q = np.array([u, v]) - s * r, np.array([u, v]) + s * r
    W = Wall(M, S, p, q)
    if (W.n[0] * S.e[0] + W.n[1] * S.e[1]) * d[0] + (W.n[1] * S.e[0] - W.n[0] * S.e[1]) * d[1] < 0:
        W = Wall(M, S, q, p)
    H = [_arched(r + k * r * .42, r * .26, y - r * .35, y + r * (.42 if k else .62), 6) for k in ((-1, 0, 1) if lit == 3 else ())]
    g = shapely.box(0, TERRACE, 2 * r, y).union(_half(r, y, r, 12))
    W.plate(g.difference(shapely.union_all(H)) if H else g, 0, -.5, BLANK)
    for h in H:
        W.flat(h, -.45, GLASS)
        W.plate(h.buffer(.25).difference(h).intersection(shapely.box(0, y, 99, 99)), .08, 0, BLANK)
    W.plate(_ring(r, y, r - .45, r + .25, 12), .28, -.3, BLANK)
    a = np.linspace(0, math.pi, 13)
    for t0, t1 in zip(a, a[1:]):
        P = [W.P(r - (r + .3) * math.cos(t), y + (r + .3) * math.sin(t), z) for t, z in ((t0, .45), (t1, .45), (t1, -long), (t0, -long))]
        quad(M, P, tuple(np.array(P[0]) + np.array(P[1]) - 2 * np.array(W.P(r, y, .45))), PITCHED)


def _body(M, S, fine) -> None:
    """All behind the front: a ring of marble rooms, over them aisles of brick, over those the cross with a dome on each arm and one in the middle."""
    ring = CHURCH[1:-1]
    for p, q in zip(ring, ring[1:]):
        if p[1] < -24 and p[0] < 33 and abs(p[1] - q[1]) < 1 or p == (21.6, 31.9):
            continue
        W = Wall(M, S, q, p)
        low = min(p[0], q[0]) > 76
        clean = p[1] > 20 or p[1] < -30
        with wearing(M, **({} if clean else dict(BLANK=(K.BRICK, "#9d6248", 0)))):
            W.plate(shapely.box(0, S.low, W.L, 10 if low else TERRACE), 0, 0, BLANK)
            if W.L > 5 and fine:
                for x in np.arange(W.L % 4 / 2 + 2, W.L - 1, 4):
                    g = _arched(x, 1.1, 6.5, 9.0, 6)
                    W.flat(g, .03, SHEET)
                    W.plate(g.buffer(.18).difference(g), .1, 0, TRIM)
        W.ledge((10 if low else TERRACE) + .02, .5, .4)
    whole = shapely.Polygon(CHURCH)
    for g, y in ((whole.intersection(shapely.box(-9, -99, 76.1, 99)), TERRACE), (whole.intersection(shapely.box(76, -99, 99, 99)), 10)):
        M.level([S.w(*q) for q in list(shapely.get_parts(g)[np.argmax(shapely.area(shapely.get_parts(g)))].exterior.coords)[:-1]], S.y + y - .03, PITCHED)
    with wearing(M, BLANK=(K.BRICK, "#9d6248", 0)):
        Wall(M, S, (76, 6.3), (76, -14.9)).plate(shapely.box(0, 9.5, 21.2, TERRACE), 0, 0, BLANK)
    with wearing(M, BLANK=(K.BRICK, "#9f5f45", 0)):
        _block(M, S, 31, 59, -21.0, 20.8, TERRACE - .1, 19.2)
        _block(M, S, 59, 74.6, -14.2, 15.0, TERRACE - .1, 18.4)
        for u, v, r in DOMES:
            _block(M, S, u - r - .6, u + r + .6, v - r - .6, v + r + .6, 17, 25.25)
        _block(M, S, 33, 60, -7.6, 8.0, 18, 23.6)
        _block(M, S, 39.4, 53, -14, 15, 18, 23.4)
        _vault(M, S, 46.3, 28.6, (0, 1), 7.6, 9, 17.6, fine)
        _vault(M, S, 46.2, -28.6, (0, -1), 7.6, 9, 17.6, fine)
        for v0, v1 in ((20.5, 28.55), (-28.55, -20.5)):
            _block(M, S, 39, 53.6, v0, v1, TERRACE - .1, 17.7)
        # the apse
        o.lathe(M, S.w(72.5, .4), [(6.9, S.y + S.low), (6.9, S.y + 19.5), (7.2, S.y + 19.7)], 20, BLANK)
        o.lathe(M, S.w(72.5, .4), [(7.3, S.y + 19.7), (4.5, S.y + 21.6), (0, S.y + 22.8)], 20, PITCHED)
        _block(M, S, 60, 74.0, -7.4, 8.4, 18, 23.0)
    # behind the front: the two-storeyed rooms over the porch, with three lunettes to each side
    _block(M, S, 5.25, 31.2, -20.9, 20.2, TERRACE - .1, 19.4)
    for s, v in ((1, 20.55), (-1, -21.25)):
        W = Wall(M, S, (5.3, v), (31.3, v)) if s > 0 else Wall(M, S, (31.3, v), (5.3, v))
        b = W.L / 3
        gab = [(b * (i + .5), 3.1, 3.9, 19.2, 24.4) for i in range(3)]
        g = shapely.union_all([shapely.box(0, TERRACE, W.L, 19.6)] + [_ogee(x, y, rim, tip) for x, r, rim, y, tip in gab])
        W.plate(g, 0, -.5, BLANK)
        for x, r, rim, y, tip in gab:
            W.plate(_ring(x, y, r, rim, 12), .25, 0, TRIM)
            f = _ogee(x, y, rim, tip)
            _slabs(W, _half(x, y, r - .1, 10), .03, .8, 1.0)
            W.plate(f.difference(f.buffer(-.3)).intersection(shapely.box(0, y + 2, 99, 99)), .4, -.55, TRIM)
            for k in (-1, 0, 1):
                h = _arched(x + k * 1.7, 1.0, 15.6, 18.4 + (k == 0) * .4, 6)
                W.flat(h, .03, SHEET)
                W.plate(h.buffer(.2).difference(h), .12, 0, TRIM)
            if fine:
                o.finial(M, W.P(x, 0, -.2)[::2], S.y + tip - .1, 1.6)
                long, way = _climb(f, x)
                for t in np.linspace(long * .35, long * .93, 7):
                    px, py = way(t)
                    for e in (-1, 1):
                        leaf(M, W.P(x + e * (px - x), 0, -.1)[::2], S.y + py - .1, .85, W.d * e, .45)
        W.ledge(19.15, .35, .4)
        for x, r, rim, y, tip in gab:  # each has a barrel of lead behind it
            a = np.linspace(0, math.pi, 9)
            for t0, t1 in zip(a, a[1:]):
                P = [W.P(x - 3.6 * math.cos(t), 19.1 + 3.6 * math.sin(t), z) for t, z in ((t0, -.4), (t1, -.4), (t1, -11.5), (t0, -11.5))]
                quad(M, P, tuple(np.array(P[0]) + np.array(P[1]) - 2 * np.array(W.P(x, 19.1, -.4))), PITCHED)
        for i in range(1, 4):
            _shrine(M, S, 5.3 + b * i, v - s * .2, 21.4, 6.2, fine, .8, 3)
    c = Wall(M, S, (5.3, -7), (5.3, 7))
    a = np.linspace(0, math.pi, 13)
    for t0, t1 in zip(a, a[1:]):  # and the great barrel of the nave behind the window
        P = [c.P(7 - 5.3 * math.cos(t), 17.9 + 5.3 * math.sin(t), z) for t, z in ((t0, 0), (t1, 0), (t1, -16), (t0, -16))]
        quad(M, P, tuple(np.array(P[0]) + np.array(P[1]) - 2 * np.array(c.P(7, 17.9, 0))), PITCHED)


def _blind(W: Wall, x, w, seed, fine, what) -> None:
    """An arch on the flank of the church: columns in two orders, a hollow of coloured marble, in it a window or a relief."""
    M = W.M
    R = w / 2 - .5
    g = shapely.box(x - R, 0, x + R, SPRING + .01).union(_half(x, SPRING, R, 12))
    with wearing(M, BLANK=(K.PLASTER, "#8fa197", 0) if what else (K.MARBLE, "#c9c6be", 1.2)):
        W.flat(g, -.9, BLANK)
    W.plate(_ring(x, SPRING, R, R + .5, 12), .25, -.9, TRIM)
    if what == "grille":
        h = _half(x, 6.6, R - .2, 12)
        W.flat(h.union(shapely.box(x - R + .2, 5.2, x + R - .2, 6.61)), -.85, GLASS)
        for k in np.linspace(-R + .5, R - .5, 9):
            W.box(x + k - .05, x + k + .05, 5.2, 6.6 + math.sqrt(max((R - .25) ** 2 - k * k, 0)), -.84, -.72, IRON)
        for y in np.arange(5.8, 9.4, .7):
            hw = math.sqrt(max((R - .25) ** 2 - max(y - 6.6, 0) ** 2, 0))
            W.box(x - hw, x + hw, y - .05, y + .05, -.84, -.74, IRON)
        W.box(x - R, x + R, 0, 4.6, -.9, -.45, TRIM)
        W.box(x - R + .2, x + R - .2, 4.6, 5.0, -.9, -.1, TRIM)
        W.plate(shapely.Polygon([(x - R + .2, 5.0), (x + R - .2, 5.0), (x, 6.3)]), -.3, -.8, TRIM)
        for k in (-1, 1):
            _col(M, W.P(x + k * (R - .5), 0, -.2)[::2], W.S.y, W.S.y + 4.6, .25, GRAY, fine)
    else:
        h = _arched(x, R * 1.05, 4.6, 8.2, 8)
        W.flat(h, -.86, SHEET)
        if fine:
            holes = [cusped(x + k * R * .34, R * .14, 4.7, 6.5) for k in (-1, 0, 1)] + [foils(x + k * R * .2, 7.1, R * .17, 4, math.pi / 4, 2) for k in (-1, 1)]
            W.plate(h.difference(shapely.union_all(holes)), -.7, -.84, TRIM)
        W.plate(h.buffer(.2).difference(h), -.68, -.9, TRIM)
        for k, y, hue in ((-1, 10.2, PURPLE), (1, 10.2, PURPLE), (0, 11.3, WHITE)):
            if y + .5 < SPRING + R:
                n = len(M.C)
                W.plate(shapely.Point(x + k * R * .45, y).buffer(R * .17, quad_segs=6), -.8, -.9, BLANK)
                _dyed(M, n, hue)


def _flanks(M, S, fine) -> None:
    """South, towards the palace: a barred arch, one of green marble, and the treasury's thick walls in slabs. North: four bays with saints and slabs between."""
    W = Wall(M, S, (3.6, RIGHT), (21.6, RIGHT))
    bays = [(5.0, 7.6), (13.0, 6.2)]
    W.plate(shapely.box(0, S.low, W.L, TERRACE).difference(shapely.union_all([shapely.box(x - w / 2 + .5, -9, x + w / 2 - .5, SPRING + .01).union(_half(x, SPRING, w / 2 - .5, 12)) for x, w in bays])), 0, -.9, BLANK)
    _blind(W, *bays[0], 0, fine, "grille")
    _blind(W, *bays[1], 0, fine, "green")
    for x, w in ((.6, .9), (9.45, 1.5), (16.6, 1.4)):
        _pier(W, x, w, [PALE, GREEN, GRAY], fine)
        if w > 1:
            d = _arched(x, .8, 10.7, 12.9, 6)
            with wearing(M, BLANK=(K.PLASTER, BRIGHT, 0)):
                W.flat(d, .03, BLANK)
            W.plate(d.buffer(.17).difference(d), .14, 0, TRIM)
    _slabs(W, shapely.box(.3, 10.2, W.L - .2, TERRACE - .5).difference(shapely.union_all([_half(x, SPRING, w / 2 + .1, 12) for x, w in bays] + [shapely.box(x - .7, 10, x + .7, 13.2) for x in (9.45, 16.6)])), .022, .9, 1.7)
    N = Wall(M, S, (31.2, LEFT + .05), (3.6, LEFT + .05))
    b = N.L / 4
    N.plate(shapely.box(0, S.low, N.L, TERRACE).difference(shapely.union_all([
        shapely.box(b * (i + .5) - b / 2 + .9, -9, b * (i + .5) + b / 2 - .9, SPRING + .01).union(_half(b * (i + .5), SPRING, b / 2 - .9, 12)) for i in range(4)])), 0, -.9, BLANK)
    for i in range(4):
        _blind(N, b * (i + .5), b - .8, i, fine, "" if i % 2 else "green")
        _pier(N, max(b * i, .7), .9, [GRAY, PALE], fine)
        _relief(N, max(b * i, .8), 10.8, 13, .9, fine)
    # the treasury
    T = Wall(M, S, (21.6, 23.9), (21.6, 31.9)), Wall(M, S, (21.6, 31.9), (27.5, 31.9))
    for V in T:
        V.plate(shapely.box(0, S.low, V.L, TERRACE), 0, 0, BLANK)
        V.box(-.1, V.L + .1, S.low, .8, 0, .35, TRIM, top=.1)
        for k, y0 in enumerate((1.2, 4.6, 8.0, 10.9)):
            y1 = (4.3, 7.7, 10.6, 13.3)[k]
            n = max(2, round(V.L / 1.9))
            for i in range(n):
                g = shapely.box(V.L * i / n + .12, y0, V.L * (i + 1) / n - .12, y1)
                j = len(M.C)
                V.plate(g, .05, 0, BLANK)
                _dyed(M, j, ("#b9b7ae", "#a9b0a8", "#c9bfae", "#b0a59a", "#9da7a0")[(i * 3 + k * 2) % 5])
        V.ledge(7.85, .25, .2)
    for y in (3.0, 9.2):
        for x in (2.4, 5.6):
            T[0].flat(shapely.box(x - .5, y - .9, x + .5, y + .9), .09, SHEET)
    for V, x0, x1 in ((W, .0, W.L), (N, 0, N.L), (T[0], 0, T[0].L), (T[1], 0, T[1].L)):
        V.box(x0, x1, TERRACE - .35, TERRACE - .15, 0, .5, TRIM)
        V.box(x0, x1, TERRACE - .15, TERRACE + .06, 0, .75, TRIM)
        _rail(V, x0 + .2, x1 - .2, TERRACE + .06, .4, 1.1, fine=fine, step=.4)
    for v, s in ((RIGHT, 1), (LEFT, -1)):
        V = Wall(M, S, (0, v), (3.6, v)) if s > 0 else Wall(M, S, (3.6, v), (0, v))
        V.box(-.0, 3.6, TERRACE - .35, TERRACE + .06, 0, .7, TRIM)
        _rail(V, .1, 3.5, TERRACE + .06, .4, 1.1, fine=fine)


def _basilica(M, S, fine) -> None:
    _face(M, S, fine)
    _crown(M, S, fine)
    _body(M, S, fine)
    _flanks(M, S, fine)
    for q in DOMES:
        _dome(M, S, *q, fine)


# ------------------------------------------------------------------------------------------------ its tower

def _campanile(M, S, fine) -> None:
    """A shaft of plain brick with flat ribs that end in small arches, a chamber of white stone for the bells, a cube of brick, and a green spire with an angel."""
    mid = 6.2
    c, d = S.w(mid, .05), S.e
    Y = S.y
    M.box(c, d, (6.35, 6.35), Y + S.low, Y + .8, TRIM)
    M.box(c, d, (5.75, 5.75), Y + .8, Y + 51, BLANK)
    sq = lambda r: [(mid - r, .05 - r), (mid - r, .05 + r), (mid + r, .05 + r), (mid + r, .05 - r)]
    cor = lambda r, prof, kind=TRIM: o.moulding(M, [S.w(*q) for q in sq(r)], [(a, Y + y) for a, y in prof], True, kind)
    ring = lambda r: [Wall(M, S, p, q) for p, q in zip(sq(r), sq(r)[1:] + sq(r)[:1])]
    for i, W in enumerate(ring(6.1)):
        L, n = W.L, 5
        b = (L - .8) / n
        rib_ = [(0, .75)] + [(.4 + b * k - .3, .4 + b * k + .3) for k in range(1, n)] + [(L - .75, L)]
        for x0, x1 in rib_:
            W.box(x0, x1, .8, 48.6, -.36, 0, BLANK)
            if fine and x0 > .1 and x1 < L - .1:
                W.box(x0 + .14, x1 - .14, .8, 48.5, -.1, .10, BLANK)
        # five round heads in white on the ribs, a frieze over them
        g = shapely.box(0, 48.0, L, 51.2).difference(shapely.union_all([_arched(.4 + b * (k + .5), b - .62, 47, 50.2, 8) for k in range(n)]))
        W.plate(g, .12, -.36, TRIM)
        for k in range(n):
            W.plate(_ring(.4 + b * (k + .5), 50.2 - (b - .62) / 2, (b - .62) / 2 - .02, (b - .62) / 2 + .22, 8), .26, .1, TRIM)
        for k, y in enumerate(np.linspace(5.5, 43.5, 8)):  # the ramp inside climbs past a window on each side
            x, y = .4 + b * .5 + (.0), y + i * 1.2
            h = _arched(x, .75, y, y + 1.7, 5)
            W.plate(h.buffer(.24).difference(h), -.2, -.35, TRIM)
            W.flat(h, -.32, SHEET)
    cor(6.1, [(.12, 51.2), (.3, 51.3), (.3, 51.5), (.12, 51.6), (.12, 53.6), (.4, 53.9), (.4, 54.3), (1.0, 54.6), (1.0, 55.1), (1.1, 55.3), (-1, 55.4)])
    # the chamber of the bells
    for W in ring(5.95):
        L, n, w = W.L, 4, 1.55
        x0 = L / 2 - 4.1
        H = [_arched(x0 + 8.2 * (k + .5) / n, w, 55.9, 61.2, 9) for k in range(n)]
        W.plate(shapely.box(0, 55.2, L, 63).difference(shapely.union_all(H)), 0, -.9, TRIM)
        W.box(0, L, 55.3, 55.85, 0, .25, TRIM)
        for k in range(n):
            x = x0 + 8.2 * (k + .5) / n
            W.plate(_ring(x, 61.2 - w / 2, w / 2, w / 2 + .22, 8), .12, 0, TRIM)
            W.box(x - w / 2, x + w / 2, 56.0, 56.9, -.6, -.45, TRIM)
        for k in range(n + 1):
            x = x0 + 8.2 * k / n
            with_ = W.P(x, 0, .1)[::2]
            _col(M, with_, Y + 55.85, Y + 60.45, .26, None, fine)
        for x in (.62, L - .62):
            W.box(x - .6, x + .6, 55.3, 62.2, 0, .3, TRIM)
            W.box(x - .68, x + .68, 61.5, 62.2, 0, .42, TRIM)
            if fine:
                W.box(x - .35, x + .35, 56.4, 61.0, .3, .36, TRIM)
    M.box(c, d, (4.3, 4.3), Y + 55.0, Y + 62.5, SHEET)
    cor(5.95, [(.1, 62.0), (.35, 62.1), (.35, 62.7), (.2, 62.8), (.2, 63.5), (.55, 63.8), (1.15, 64.1), (1.15, 64.5), (1.25, 64.65), (-1.5, 64.75)])
    for W in ring(6.5):
        _rail(W, .2, W.L - .2, 64.7, -.25, 1.15, .42, fine, 3.0)
    # the cube, with a lion on two of its sides and Venice as Justice on the others
    M.box(c, d, (5.2, 5.2), Y + 64.6, Y + 73, BLANK)
    for i, W in enumerate(ring(5.2)):
        L = W.L
        for a, b, y0, y1, z in ((0, L, 64.7, 66.2, .3), (0, L, 72.2, 73.2, .3), (0, .75, 66.2, 72.2, .3), (L - .75, L, 66.2, 72.2, .3)):
            W.box(a, b, y0, y1, 0, z, TRIM)
        g = shapely.box(1.15, 66.6, L - 1.15, 71.8)
        W.plate(g.difference(g.buffer(-.2, join_style="mitre")), .1, 0, TRIM)
        if i % 2 == 0:  # (west and east: she sits between two lions)
            o.carved(M, "n2" if fine else "f2", W.P(L / 2, 0, .3)[::2], Y + 67.0, W.n, (5.4, 3.9, 3.4))
            for e in (-1, 1):
                o.carved(M, "fl", W.P(L / 2 + e * 1.4, 0, .25)[::2], Y + 67.0, W.d * e, (2.0 * e, 2.0, 2.0))
            W.box(L / 2 - 2.6, L / 2 + 2.6, 66.75, 67.05, 0, .7, TRIM)
        else:
            _lion(W, L / 2, 67.1, 3.4, .1)
    cor(5.2, [(.3, 73.0), (.45, 73.2), (.45, 73.6), (1.0, 73.9), (1.0, 74.3), (1.12, 74.55), (-.4, 74.7)])
    # the spire
    top, r = 94.2, 5.0
    with wearing(M, PITCHED=(K.PLASTER, "#7fae93", 0)):
        o.tent(M, [S.w(*q) for q in sq(r)], Y + 74.7, (c[0], Y + top + .6, c[1]), PITCHED)
        for s in range(1, 12 if fine else 1):  # its sheets of copper
            k = s / 12
            for W in ring(r * (1 - k)):
                j = len(M.C)
                W.box(0, W.L, 74.7 + (top - 74.1) * k - .05, 74.7 + (top - 74.1) * k + .03, -.05, .05, PITCHED)
                _dyed(M, j, "#6c9a80")
    for a, b in ((-1, -1), (-1, 1), (1, 1), (1, -1)):
        p, q = S.w(mid + a * r, .05 + b * r), (c[0], Y + top + .3, c[1])
        M.bar((p[0], Y + 74.7, p[1]), q, .55, .55, K.HEWN, TRIM) if not fine else _edge(M, p, Y + 74.7, q)
    M.box(c, d, (.55, .55), Y + top - 1.3, Y + top - .1, TRIM)
    o.lathe(M, c, [(.5, Y + top - .1), (.75, Y + top + .1), (.4, Y + top + .35), (.42, Y + top + .5)], 10, GILT)
    with wearing(M, TRIM=(K.GOLD, "#d9a733", 0)):
        saint(M, c, Y + top + .5, 3.9, -S.e, 0, "n")
        side = np.array([-S.e[1], S.e[0]])
        for e in (-1, 1):  # the angel's wings
            w = [np.array(c) + S.e * .25 + side * e * t for t in (.1, .55, .95, .8, .35)]
            q = [(p[0], Y + top + y, p[1]) for p, y in zip(w, (3.2, 4.4, 4.2, 2.6, 1.6))]
            for k in (-1, 1):
                o.pane(M, [(x + S.e[0] * .04 * k, y, z + S.e[1] * .04 * k) for x, y, z in q], TRIM, (c[0] + S.e[0] * (.25 - k), Y + top, c[1] + S.e[1] * (.25 - k)))


def _edge(M, p, y, tip) -> None:
    """A white rib up a corner of the spire."""
    a, b = np.array([p[0], y, p[1]]), np.array(tip)
    way = np.array([p[0] - tip[0], 0, p[1] - tip[2]])
    way /= np.linalg.norm(way)
    side = np.array([-way[2], 0, way[0]])
    A, B = ([q + side * s * k + way * w * k for s, w in ((-.42, -.42), (-.42, .06), (0, .22), (.42, .06), (.42, -.42))] for q, k in ((a, 1), (b, .5)))
    for i in range(4):
        n = np.cross(B[i] - A[i], A[i + 1] - A[i])
        quad(M, [A[i], A[i + 1], B[i + 1], B[i]], tuple(n * np.sign(n @ (A[i] + A[i + 1] - 2 * (a - way * .3)))), TRIM)


def _lion(W: Wall, x, y, h, z) -> None:
    """The winged lion with its paw on a book, in relief: a walking body, a mane, a wing raised over its back."""
    e = lambda cx, cy, a, b, t=0: shapely.affinity.rotate(shapely.affinity.scale(shapely.Point(cx, cy).buffer(1, quad_segs=5), a, b), t)
    body = [e(.1, .42, .42, .15), e(-.36, .60, .20, .23), e(.40, .40, .16, .19)]
    legs = [shapely.box(-.42, 0, -.31, .5), shapely.box(-.16, 0, -.05, .4), shapely.box(.26, 0, .37, .36), shapely.box(.44, 0, .55, .36), shapely.box(-.72, .2, -.45, .46)]
    wing = shapely.Polygon([(-.2, .5), (0, .95), (.55, 1.12), (.5, .95), (.62, .92), (.45, .78), (.52, .7), (.15, .5)])
    tail = shapely.LineString([(.52, .45), (.70, .35), (.72, .62), (.82, .74)]).buffer(.025)
    put = lambda g: shapely.transform(g, lambda q: q * h + (x, y))
    W.plate(put(shapely.union_all([*body, *legs, tail])), z + .32, z - .05, TRIM)
    W.plate(put(wing), z + .46, z, TRIM)
    W.plate(put(e(-.44, .66, .15, .17)), z + .62, z, TRIM)
    W.plate(put(e(-.50, .66, .085, .10)), z + .74, z, TRIM)
    W.box(x - .85 * h, x + .85 * h, y - .15, y, 0, z + .45, TRIM)


# ------------------------------------------------------------------------------------------------ the palace

HALL, LODGE, EAVE = 6.55, 14.7, 24.9  # the top of the lower arches, of the open gallery, and of the wall
PINK, CHALK, SLATY = ["#cfa893", "#caa18e", "#d3b09c"], ["#dacdbd", "#d5c5b4", "#ddd2c4"], "#a9a79c"


def _diaper(W: Wall, holes, fine, y0=LODGE, y1=EAVE) -> None:
    """The great wall: small blocks of white and rose marble that make lozenges in lozenges, a gray cross in the heart of each."""
    if not fine:
        with wearing(W.M, BLANK=(K.PLASTER, "#d4bba9", 0)):
            W.plate(shapely.box(0, y0, W.L, y1).difference(shapely.union_all(holes)) if holes else shapely.box(0, y0, W.L, y1), 0, 0, BLANK)
        return
    n = round((y1 - y0) / .18)
    h, P = (y1 - y0) / n, W.L / max(1, round(W.L / 2.95))
    m = round(W.L / P) * 16
    x = (np.arange(m) + .5) / 16
    shut = shapely.union_all(holes) if holes else shapely.Polygon()
    boxes = [q.bounds for q in holes]
    with wearing(W.M, BLANK=(K.PLASTER, PINK[0], 0)):
        for j in range(n):
            a, b = y0 + j * h, y0 + (j + 1) * h
            t = np.abs(1 - 2 * np.abs(x % 1 - .5) - 2 * abs((j + .5) / 14 % 1 - .5))
            kind = np.select([t < .13, t < .37, t < .62, t < .86], [0, 1, 0, 1], 2)
            cut = [0, *(np.flatnonzero(kind[1:] != kind[:-1]) + 1), m]
            for i, k in zip(cut, cut[1:]):
                q, r = i / 16 * P, k / 16 * P
                c = len(W.M.C)
                if any(q < X1 and r > X0 and a < Y1 and b > Y0 for X0, Y0, X1, Y1 in boxes):
                    W.flat(shapely.box(q, a, r, b).difference(shut), 0, BLANK)
                else:
                    quad(W.M, [W.P(q, a), W.P(r, a), W.P(r, b), W.P(q, b)], W.face, BLANK)
                hue = SLATY if kind[i] == 2 else (PINK, CHALK)[kind[i]][(i * 7 + j * 5) % 3]
                _dyed(W.M, c, hue)
        W.flat(shapely.box(0, y0, W.L, y1).difference(shut), -.05, BLANK)


def _great(W: Wall, x, w, y0, y1, fine, lights=0) -> None:
    """A pointed window as broad as a street door is high, leaded, in a frame of twisted rolls."""
    g = _pointed(x, w, y0, y1 - w * .72, w * .72)
    W.plate(g.buffer(.52, quad_segs=3).difference(g).intersection(shapely.box(x - 9, y0 - .3, x + 9, 99)), .18, -.85, TRIM)
    if fine:
        W.plate(g.buffer(.52, quad_segs=3).difference(g.buffer(.36, quad_segs=3)).intersection(shapely.box(x - 9, y0, x + 9, 99)), .30, .1, TRIM)
    W.box(x - w / 2 - .7, x + w / 2 + .7, y0 - .4, y0, -.8, .42, TRIM)
    W.flat(g, -.8, GLASS)
    if lights:
        k = w / lights
        holes = [cusped(x - w / 2 + k * (i + .5), k * .38, y0, y1 - w * .72) for i in range(lights)] + [foils(x + s * k * .5, y1 - w * .55, k * .40, 4, math.pi / 4, 2) for s in ((-1, 1) if lights == 3 else (0,))]
        W.plate(g.difference(shapely.union_all(holes).intersection(g.buffer(-.08))), -.3, -.55, TRIM)
        return
    inside = lambda q: g.intersection(q).bounds
    for i in range(1, 6):
        t = .075 if i in (2, 4) else .03
        b = inside(shapely.box(x - w / 2 + w * i / 6 - .01, 0, x - w / 2 + w * i / 6 + .01, 99))
        W.box(x - w / 2 + w * i / 6 - t, x - w / 2 + w * i / 6 + t, y0, b[3], -.78, -.62, IRON)
    for y in np.arange(y0 + .7, y1 - .3, .7):
        b = inside(shapely.box(0, y - .01, 999, y + .01))
        W.box(b[0], b[2], y - .045, y + .045, -.78, -.64, IRON)


def _eye(W: Wall, x, y, fine, r=.78) -> None:
    """A round window near the roof, four leaves of stone in it."""
    if not fine:
        return W.flat(shapely.Point(x, y).buffer(r - .25, quad_segs=2), .03, GLASS)
    ring = shapely.Point(x, y).buffer(r, quad_segs=7)
    W.plate(ring.difference(shapely.Point(x, y).buffer(r - .28, quad_segs=7)), .15, -.5, TRIM)
    W.plate(shapely.Point(x, y).buffer(r - .26, quad_segs=7).difference(foils(x, y, r - .32, 4, 0, 3)), -.1, -.3, TRIM)
    W.flat(shapely.Point(x, y).buffer(r - .2, quad_segs=5), -.42, GLASS)


def _lace(W: Wall, x0, x1, fine, y=EAVE) -> None:
    """White against the sky: pierced leaves of stone, a thin spike between every two."""
    n = max(1, round((x1 - x0) / 1.72))
    b = (x1 - x0) / n
    W.box(x0, x1, y - .55, y - .3, -.0, .16, TRIM)
    W.box(x0 - .02, x1 + .02, y - .3, y + .06, -.9, .36, TRIM)
    if fine:
        for x in np.arange(x0 + .2, x1, .43):
            W.box(x - .1, x + .1, y - .8, y - .55, 0, .14, TRIM)
    for i in range(n):
        x = x0 + b * (i + .5)
        g = shapely.Polygon([(x - .50, y), (x + .50, y), (x + .50, y + .62), (x + .62, y + .80), (x + .40, y + 1.12), (x + .33, y + 1.42), (x + .20, y + 1.50), (x + .13, y + 1.82), (x + .05, y + 1.9), (x, y + 2.25),
                             (x - .05, y + 1.9), (x - .13, y + 1.82), (x - .20, y + 1.50), (x - .33, y + 1.42), (x - .40, y + 1.12), (x - .62, y + .80), (x - .50, y + .62)])
        if fine:
            g = g.difference(shapely.union_all([cusped(x, .27, y + .1, y + .98), foils(x, y + 1.28, .16, 3, math.pi / 2, 2)]))
        W.plate(g, -.12, -.42, TRIM)
        if i:
            c = W.P(x0 + b * i, 0, -.27)[::2]
            o.lathe(W.M, c, [(.13, W.S.y + y), (.11, W.S.y + y + .3), (0, W.S.y + y + 1.9)], 5 if fine else 4, TRIM)


def _capital(M, c, d, y0, y1, r, fine) -> None:
    """A capital of great leaves with a slab of eight sides on it: people know the thirty-six below one by one."""
    if fine:
        with wearing(M, TRIM=(K.STONE, "#cfc9bb", 5.1)):
            o.carved(M, "fc", c, y0, (-d[1], d[0]), (r * .98, (y1 - y0) * .86 / 2.5 * 1.0, r * .98))
    o.lathe(M, c, [(r * 1.0, y0 - .06), (r * 1.1, y0), (r * 1.0, y0 + .06), (r * 1.04, y0 + (y1 - y0) * .35), (r * 1.3, y0 + (y1 - y0) * .72), (r * 1.42, y0 + (y1 - y0) * .84)], 16 if fine else 8, TRIM, crease=1)
    o.lathe(M, c, [(r * 1.42, y1 - (y1 - y0) * .16), (r * 1.66, y1 - (y1 - y0) * .13), (r * 1.66, y1)], 8, TRIM, math.pi / 8)
    o.slab(M, o.ngon(c, r * 1.66, 8, math.pi / 8), y1 - .02, y1, TRIM)


def _arcades(M, S, p, q, n, fine, ends=(1, 1)) -> Wall:
    """Two storeys one can walk into. Below: short thick columns and pointed arches; above, two bays to one: thin columns, arches like flames, and between their
    tips rings with four leaves cut through. `ends`: is there a corner of the house at its left, at its right?"""
    W, Y = Wall(M, S, p, q), S.y
    b, t = W.L / n, .95
    cap, spring, top = 1.0, 4.25, 6.05
    for i in range(0, n, 3):
        k = min(3, n - i)
        x0, x1 = b * i, b * (i + k)
        heads = [_pointed(b * (i + j + .5), b - 1.12, spring - 1, spring, top - spring, 9 if fine else 4) for j in range(k)]
        W.plate(shapely.box(x0, spring, x1, HALL).difference(shapely.union_all(heads)), 0, -t, TRIM)
        for h in heads:
            band = h.buffer(.42, join_style="mitre", quad_segs=3).difference(h).intersection(shapely.box(x0, spring, x1, 99))
            W.plate(band, .10, 0, TRIM)
            if fine:
                W.plate(h.buffer(.42, join_style="mitre", quad_segs=3).difference(h.buffer(.30, join_style="mitre", quad_segs=3)).intersection(shapely.box(x0, spring, x1, 99)), .2, .1, TRIM)
    for i in range(n + 1):
        end = i == 0 and ends[0] or i == n and ends[1]
        r = .66 if end else .47
        x = min(max(b * i, .0 if not end else r - .1), W.L - (0 if not end else r - .1))
        if i == 0 and ends[0]:
            continue  # (the wall round the corner has it already)
        c = W.P(x, 0, -t / 2 if not end else -r + .1)[::2]
        o.lathe(M, c, [(r * 1.02, Y + S.low), (r, Y + 1.5), (r * .93, Y + spring - cap)], 24 if fine else 9, TRIM)
        _capital(M, c, W.d, Y + spring - cap, Y + spring, r * .93, fine)
    W.box(0, W.L, HALL, HALL + .16, -.4, .16, TRIM)
    W.box(0, W.L, HALL + .16, HALL + .55, -.4, .08, TRIM)
    W.box(-.02, W.L + .02, HALL + .55, HALL + .75, -1.1, .34, TRIM)
    floor = HALL + .75
    # the gallery
    m, s = 2 * n, b / 2
    neck, rise, ring = floor + 3.45, floor + 5.25, floor + 5.55
    for i in range(0, m, 4):
        k = min(4, m - i)
        x0, x1 = s * i, s * (i + k)
        holes, frames = [], []
        for j in range(k):
            x = s * (i + j + .5)
            holes.append(shapely.union_all([cusped(x, s / 2 - .27, neck - .1, neck + 1.28), shapely.Polygon([(x - .36, neck + 1.02), (x + .36, neck + 1.02), (x + .12, neck + 1.42), (x, rise - .02), (x - .12, neck + 1.42)])]))
            f = _ogee(x, neck + .15, s / 2 - .16, rise + .22, 40, 6).union(shapely.box(x - s / 2 + .16, neck - 1, x + s / 2 - .16, neck + .16))
            frames.append(f.buffer(.10).difference(f.buffer(-.04)).intersection(shapely.box(x - s / 2, neck, x + s / 2, 99)))
        rings = [(s * j, ring) for j in range(i, i + k + 1)]
        eyes = [foils(x, y, .66, 4, math.pi / 4 * 0, 4 if fine else 2) for x, y in rings]
        W.plate(shapely.box(x0, neck, x1, LODGE - .6).difference(shapely.union_all([*holes, *eyes])), 0, -.5, TRIM)
        for x, y in rings if fine else ():
            g = shapely.Point(x, y).buffer(.98, quad_segs=6).difference(shapely.Point(x, y).buffer(.80, quad_segs=6)).intersection(shapely.box(x0, 0, x1, LODGE - .6))
            W.plate(g, .14, 0, TRIM)
        for f in frames if fine else ():
            W.plate(f.difference(shapely.union_all([shapely.Point(x, y).buffer(.99, quad_segs=6) for x, y in rings])).simplify(.012), .10, 0, TRIM)
    for i in range(1 if ends[0] else 0, m + 1):
        end = i == m and ends[1]
        r = .34 if end else .22 if i % 2 else .25
        c = W.P(min(max(s * i, 0), W.L - (r if end else 0)), 0, -.25 if not end else -r)[::2]
        _col(M, c, Y + floor, Y + neck, r, None, fine, cap=.62)
    if fine:  # the rods that tie the arches
        W.box(0, W.L, neck - .04, neck + .01, -.28, -.23, IRON)
    for i in range(m):
        x0, x1 = s * i + .27, s * (i + 1) - .27
        W.box(x0, x1, floor + .92, floor + 1.06, -.38, -.10, TRIM)
        k = 5 if fine else 0
        if not fine:
            W.box(x0, x1, floor, floor + .92, -.3, -.2, TRIM)
        for j in range(k):
            M.box(W.P(x0 + (x1 - x0) * (j + .5) / k, 0, -.24)[::2], W.d, (.055, .055), Y + floor, Y + floor + .92, TRIM)
    W.box(0, W.L, LODGE - .6, LODGE - .42, -.5, .14, TRIM)
    W.box(0, W.L, LODGE - .42, LODGE - .16, -.5, .06, TRIM)
    W.box(-.02, W.L + .02, LODGE - .16, LODGE + .04, -.6, .30, TRIM)
    if fine:
        for x in np.arange(.35, W.L, .7):  # roses along the ledges
            for y in (LODGE - .29, HALL + .355):
                W.box(x - .11, x + .11, y - .1, y + .1, .06, .15, TRIM)
    return W


def _walk(M, S, p, q, n, fine, start=0.0) -> None:
    """What lies behind the arcades: floors, a vault on ribs, a wall of old plaster with barred windows, all in shade."""
    W, D = Wall(M, S, p, q), WALK
    b = W.L / n
    with wearing(M, BLANK=(K.PLASTER, "#ae9873", 0), LEVEL=(K.STONE, "#8d877c", .8)):
        quad(M, [W.P(0, .05, 0), W.P(W.L, .05, 0), W.P(W.L, .05, -D), W.P(0, .05, -D)], (0, 1, 0), LEVEL)
        quad(M, [W.P(0, HALL + .76, -.3), W.P(W.L, HALL + .76, -.3), W.P(W.L, HALL + .76, -D), W.P(0, HALL + .76, -D)], (0, 1, 0), LEVEL)
        m, k = (10, 8) if fine else (2, 3)
        z, half = np.linspace(-.9, -D + .02, k + 1), (D - .92) / 2
        y = lambda v: 4.25 + 2.15 * math.sqrt(max(1 - ((v + .9) / half + 1) ** 2, 0))
        g = lambda t: 4.25 + 2.1 * (1 - abs(2 * t - 1) ** 2.2) ** .55
        for i in range(n):  # over each bay two vaults cross
            Y = [[max(y(v), g(j / m)) for v in z] for j in range(m + 1)]
            for j in range(m):
                for h in range(k):
                    c = [W.P(b * (i + e / m), Y[e][f], z[f]) for e, f in ((j, h), (j + 1, h), (j + 1, h + 1), (j, h + 1))]
                    for t in (c[:3], [c[0], c[2], c[3]]):
                        quad(M, t, (0, -1, 0), BLANK)
        for i in range(n + 1) if fine else ():  # from each column a rib over to the wall
            x = min(max(b * i, .25), W.L - .25)
            for z0, z1 in zip(z, z[1:]):
                quad(M, [W.P(x - .24, y(z0) - .14, z0), W.P(x + .24, y(z0) - .14, z0), W.P(x + .24, y(z1) - .14, z1), W.P(x - .24, y(z1) - .14, z1)], (0, -1, 0), TRIM)
                for e in (-1, 1):
                    quad(M, [W.P(x + e * .24, y(z0) - .14, z0), W.P(x + e * .24, y(z0) + .3, z0), W.P(x + e * .24, y(z1) + .3, z1), W.P(x + e * .24, y(z1) - .14, z1)], (W.d[0] * e, 0, W.d[1] * e), TRIM)
            W.box(x - .3, x + .3, 0, 4.1, -D, -D + .22, TRIM)
            W.box(x - .4, x + .4, 3.85, 4.25, -D, -D + .34, TRIM)
        V = Wall(M, S, p, q)
        V.a = V.a - V.n * D
        low = [_arched(b * (i + .5), 1.15, 2.2, 5.0, 5) for i in range(n) if b * i > start]
        high = [_arched(b * (i + .5), 1.5, HALL + 1.7, 12.2, 5) if i % 3 else shapely.box(b * (i + .5) - 1, HALL + .76, b * (i + .5) + 1, 11.2) for i in range(n) if b * i > start]
        V.plate(shapely.box(start, S.low, V.L, HALL + .7).difference(shapely.union_all(low)), 0, -.4, BLANK)
    with wearing(M, BLANK=(K.PLASTER, "#93805f", 0)):
        V.plate(shapely.box(start, HALL + .7, V.L, LODGE).difference(shapely.union_all(high)), 0, -.4, BLANK)
        for g in low + high:
            V.flat(g, -.35, SHEET)
            if fine:
                V.plate(g.buffer(.22, join_style="mitre").difference(g), .08, -.02, TRIM)
        V.box(start, V.L, 0, 1.5, 0, .05, TRIM)
    with wearing(M, BLANK=(K.WOOD, "#5b4636", .3)):
        quad(M, [W.P(0, LODGE - .1, -.3), W.P(W.L, LODGE - .1, -.3), W.P(W.L, LODGE - .1, -D), W.P(0, LODGE - .1, -D)], (0, -1, 0), BLANK)


def _balcony(W: Wall, x, fine) -> None:
    """The middle of a side: a window with a balcony before it between two slender towers of shrines, over it a lion, a gable through the lace and Justice on top."""
    M, S, Y = W.M, W.S, W.S.y
    y0 = 16.2
    _great(W, x, 2.7, y0 + .2, y0 + 5.0, fine)
    g = shapely.box(x - 2.35, LODGE + .1, x + 2.35, EAVE + .9)
    w = _pointed(x, 2.7, y0 + .2, y0 + 5.0 - 2.7 * .72, 2.7 * .72).buffer(.5, quad_segs=3)
    W.plate(g.difference(w), .28, -.1, TRIM)
    for s in (-1, 1):
        for k, (a, b, d) in enumerate(((LODGE - .5, 18.3, .62), (18.3, 21.6, .52), (21.6, EAVE + .6, .42))):
            c = W.P(x + s * 2.6, 0, .35)[::2]
            M.box(c, W.d, (d * .62, d * .75), Y + a, Y + b - .25, TRIM)
            M.box(c, W.d, (d * .9, d), Y + b - .25, Y + b, TRIM, under=True)
            if fine and k:
                saint(M, W.P(x + s * 2.6, 0, .35 + d * .8)[::2], Y + a + .5, 1.7, W.n, k + (s > 0), "f")
        o.lathe(M, c, [(.34, Y + EAVE + .6), (.26, Y + EAVE + 1.4), (.32, Y + EAVE + 1.5), (0, Y + EAVE + 4.2)], 6, TRIM)
    W.box(x - 2.1, x + 2.1, 21.65, 21.95, .28, .62, TRIM)
    with wearing(M, BLANK=(K.STONE, "#bfb5a4", 5.1)):
        W.flat(shapely.box(x - 1.95, 21.95, x + 1.95, 24.6), .32, BLANK)
    _lion(W, x + .1, 22.15, 1.95, .3)
    W.box(x - 2.5, x + 2.5, EAVE + .5, EAVE + .95, -.6, .6, TRIM)
    top = _half(x, EAVE + .95, 1.9, 8)
    W.plate(top.difference(_half(x, EAVE + .95, 1.5, 8)), .4, -.4, TRIM)
    W.plate(_half(x, EAVE + .95, 1.52, 8), .2, -.3, TRIM)
    c = W.P(x, 0, 0)[::2]
    M.box(c, W.d, (.5, .4), Y + EAVE + 2.7, Y + EAVE + 3.4, TRIM, under=True)
    saint(M, c, Y + EAVE + 3.4, 3.0, W.n, 4, "n" if fine else "f")
    # the balcony on its brackets
    W.box(x - 2.0, x + 2.0, y0 - .35, y0 - .1, 0, 1.45, TRIM)
    for k in (-1.7, -.6, .6, 1.7):
        W.box(x + k - .16, x + k + .16, y0 - 1.15, y0 - .35, 0, 1.15, TRIM, top=.0)
    rail = shapely.box(x - 2.0, y0 - .1, x + 2.0, y0 + .95)
    if fine:
        rail = rail.difference(shapely.union_all([foils(x - 1.75 + .5 * i, y0 + .42, .2, 4, 0, 2) for i in range(8)]))
    W.plate(rail, 1.42, 1.26, TRIM)
    B = Wall(M, S, (0, 0), (1, 0))
    B.a, B.d, B.n, B.face, B.L = W.a, W.d, -W.n, tuple(-v for v in W.face), W.L
    B.plate(rail, -1.24, -1.26, TRIM)
    for s in (-1, 1):
        W.box(x + s * 1.93 - .07, x + s * 1.93 + .07, y0 - .1, y0 + .95, 0, 1.42, TRIM)


def _corner(M, S, u, v, fine) -> None:
    """Up the edge of the house runs a rope of stone, with people in stone at the arches' height and a small shrine on its top."""
    c, Y = S.w(u, v), S.y
    out = np.array(c) - np.array(S.w(u + (6 if u < 5 else -6), 0))
    for y in np.arange(LODGE + .1, EAVE - .4, .55 if fine else 5):
        h = min(.55 if fine else 5, EAVE - .2 - y)
        o.lathe(M, c, [(.20, Y + y), (.28, Y + y + h / 2), (.20, Y + y + h)], 8 if fine else 5, TRIM, crease=2)
    if fine:
        q = np.array(c) + out / np.hypot(*out) * .5
        for y, h in ((4.3, 2.1), (10.9, 1.9)):
            o.lathe(M, q, [(.1, Y + y - .5), (.45, Y + y - .05), (.45, Y + y)], 7, TRIM)
            saint(M, q, Y + y, h, out, int(y), "f")
    M.box(c, S.e, (.55, .55), Y + EAVE - .3, Y + EAVE + .1, TRIM, under=True)
    for p in o.square(c, S.e, .36):
        o.lathe(M, p, [(.1, Y + EAVE), (.08, Y + EAVE + 1.8)], 5, TRIM)
    if fine:
        saint(M, c, Y + EAVE + .1, 1.5, out, 1, "t")
    M.box(c, S.e, (.5, .5), Y + EAVE + 1.8, Y + EAVE + 2.0, TRIM, under=True)
    o.tent(M, o.square(c, S.e, .45), Y + EAVE + 2.0, (c[0], Y + EAVE + 4.6, c[1]), TRIM)


def _rows(M, S, p, q, fine, arches=False, y1=EAVE, rows=((1.6, 3.6), (7.6, 11.2), (13.6, 17.4), (19.4, 22.6)), step=3.9, hue=None) -> None:
    """The sides on the canal and on the court: windows under round arches in storeys. `arches`: below them two storeys of an open walk."""
    W = Wall(M, S, p, q)
    n = max(1, round(W.L / step))
    b = W.L / n
    use = [r for r in rows if r[1] < y1 - .5]
    H, deep = [], .5
    for k, (a, c) in enumerate(use):
        w = b - 1.0 if arches and k < 2 else min(1.5, b * .42)
        a = (0, 7.6)[k] if arches and k < 2 else a
        c = (5.9, 12.0)[k] if arches and k < 2 else c
        H += [(b * (i + .5), w, a, c, k) for i in range(n)] if W.L > 1.8 else []
    G = [_arched(x, w, a, c, 3 if fine else 1) for x, w, a, c, _ in H]
    with wearing(M, **(dict(BLANK=hue) if hue else {})):
        W.plate(shapely.box(0, S.low, W.L, y1).difference(shapely.union_all(G)) if fine else shapely.box(0, S.low, W.L, y1), 0, -deep if fine else 0, BLANK)
    for g, (x, w, a, c, k) in zip(G, H):
        W.flat(g, -deep + .04 if fine else .04, SHEET if arches and k < 2 else GLASS)
        if fine and not arches:
            W.plate(g.buffer(.2, join_style="mitre", quad_segs=2).difference(g), .12, 0, TRIM)
    for y in (6.9, 12.9, 18.6):
        if y < y1 - 1:
            W.ledge(y, .45, .35)
    W.ledge(y1 + .03, .6, .55)


def _paper_gate(M, S, fine) -> None:
    """Between palace and church: the gate of white stone where clerks sat, a deep door, a window of tracery over it, a gable of leaves between two shafts with needles."""
    W = Wall(M, S, (84.6, -34.3), (77.2, -34.3))
    x, Y = W.L / 2, S.y
    door, light = shapely.box(x - 1.7, 0, x + 1.7, 6.2), _pointed(x, 3.3, 9.0, 14.4 - 3.3 * .72, 3.3 * .72)
    W.plate(shapely.box(0, S.low, W.L, 15.4).difference(door.union(light.buffer(.3))), 0, -1.2, TRIM)
    W.flat(door, -1.1, SHEET)
    W.plate(door.buffer(.4, join_style="mitre").difference(door), .3, 0, TRIM)
    _great(W, x, 3.3, 9.0, 14.4, fine, 3)
    _lion(W, x + .1, 6.95, 1.7, .12)
    g = _ogee(x, 13.0, 2.75, 18.6)
    W.plate(g.difference(_half(x, 13, 2.3, 10)).intersection(shapely.box(0, 14.4, 99, 99)), .35, -.5, TRIM)
    for i in range(7 if fine else 0):
        for s in (-1, 1):
            leaf(M, W.P(x + s * (2.3 - 2.0 * (i / 6) ** .7), 0, 0)[::2], Y + 14.8 + 3.2 * i / 6, .8, W.d * s, .4)
    saint(M, W.P(x, 0, 0)[::2], Y + 18.6, 2.3, W.n, 2, "f")
    for s in (-1, 1):
        cx = x + s * 2.75
        for a, b, d in ((0, 6.8, .75), (6.8, 12.4, .62), (12.4, 16.5, .5)):
            c = W.P(cx, 0, .35)[::2]
            M.box(c, W.d, (d * .8, d), Y + a - (.6 if not a else 0), Y + b - .25, TRIM)
            M.box(c, W.d, (d * 1.05, d * 1.25), Y + b - .25, Y + b, TRIM, under=True)
            if fine and a:
                saint(M, W.P(cx, 0, .35 + d)[::2], Y + a + 1.4, 2.0, W.n, int(a + s), "f")
        o.tent(M, o.square(c, W.d, .42), Y + 16.5, (c[0], Y + 21.5, c[1]), TRIM)
    _lace(W, 0, x - 3.2, fine, 15.4) if x > 4 else None
    M.box(S.w(80.7, -25.7), S.e, (3.7, 7.2), Y + S.low, Y + 15.2, BLANK, top=PITCHED)
    M.box(S.w(80.5, -9.2), S.e, (4.0, 9.4), Y + S.low, Y + 11.5, BLANK, top=PITCHED)


def _roofs(M, S) -> None:
    """Low slopes of lead over the three wings."""
    A, B, y, h = (13.8, -28.0), (13.8, 27.4), EAVE - .15, EAVE + 4.6
    f = lambda q: _slope(M, S, q, PITCHED)
    f([((.8, -36.0), y), ((.8, 36.2), y), (B, h), (A, h)])
    f([((26.3, -19.3), y), ((26.5, 15.9), y), (B, h), (A, h)])
    f([((.8, -36.0), y), ((77.0, -36.0), y), ((77.0, -28.0), h), (A, h)])
    f([((26.3, -19.3), y), ((77.0, -18.8), y), ((77.0, -28.0), h), (A, h)])
    C, D = (101.5, 28.8), (141, 34.6)
    f([((.8, 36.2), y), ((20.5, 36.4), y), ((20.5, 27.6), h), (B, h)])
    f([((20.5, 38.4), y), ((101.8, 41.1), y), (C, h), ((20.5, 27.6), h)])
    f([((101.8, 41.1), y), ((141.7, 42.7), y), (D, h), (C, h)])
    f([((26.5, 15.9), y), ((101.5, 16.5), y), (C, h), (B, h)])
    f([((101.5, 16.5), y), ((110.0, 16.5), y), ((110.0, 30.1), h), (C, h)])
    f([((110.0, 26.5), y), ((141.7, 26.5), y), (D, h), ((110.0, 30.1), h)])


def _palace(M, S, fine) -> None:
    v0, v1, N = -36.9, 36.9, 77.2
    West = _arcades(M, S, (N, v0), (0, v0), 18, fine, (0, 1))
    South = _arcades(M, S, (0, v0), (0, v1), 17, fine, (1, 1))
    _arcades(M, S, (0, v1), (4.34, v1), 1, fine, (1, 0))
    _walk(M, S, (N, v0), (WALK, v0), 18, fine)
    _walk(M, S, (0, v0), (0, v1), 17, fine, WALK)
    for a, b, n in (((N, v0), (N, v0 + 18.2), 1), ((N - .05, v0 + 5), (N - .05, v0), 0)):
        V = Wall(M, S, *((a, b) if n == 0 else (b, a)))
        with wearing(M, BLANK=(K.BRICK, "#a97761", 0)):
            V.plate(shapely.box(0, S.low, V.L, EAVE if n else LODGE), 0, 0, BLANK)
    k = West.L / 36
    wins = [(k * 3.5, 3.2), (k * 8.0, 3.2), (k * 12.6, 3.2), (k * 21.6, 3.2), (k * 26.4, 3.2), (k * 31.2, 3.2)]
    eyes, mid = [1.6, 5.8, 10.2, 14.3, 20.4, 24.0, 28.4, 33.2], k * 17.1
    big = lambda q: [_pointed(x, w, 17.0, 21.4 - w * .72, w * .72).buffer(.4, quad_segs=3) for x, w in q]
    _diaper(West, big(wins) + ([shapely.Point(k * e, 22.9).buffer(.7) for e in eyes] if fine else []) + [shapely.box(mid - 2.2, LODGE, mid + 2.2, EAVE)], fine)
    for x, w in wins:
        _great(West, x, w, 17.0, 21.4, fine)
    for e in eyes:
        _eye(West, k * e, 22.9, fine)
    _balcony(West, mid, fine)
    k = South.L / 34
    wins, low = [(k * 3.4, 3.2), (k * 8.0, 3.2), (k * 12.6, 3.2), (k * 21.4, 3.2)], [(k * 26.2, 2.5), (k * 30.9, 2.5)]
    eyes, mid = [1.4, 5.7, 10.3, 14.2, 19.6, 24.0, 28.6, 32.8], k * 17.0
    _diaper(South, big(wins) + [_pointed(x, w, 15.9, 19.6 - w * .72, w * .72).buffer(.4, quad_segs=3) for x, w in low] +
            ([shapely.Point(k * e, 22.9).buffer(.7) for e in eyes] if fine else []) + [shapely.box(mid - 2.2, LODGE, mid + 2.2, EAVE)], fine)
    for x, w in wins:
        _great(South, x, w, 17.0, 21.4, fine)
    for x, w in low:
        _great(South, x, w, 15.9, 19.6, fine, 2)
    for e in eyes:
        _eye(South, k * e, 22.9, fine)
    _balcony(South, mid, fine)
    # round the corner on the canal the same wall goes on for a while
    E = Wall(M, S, (0, v1), (20.5, v1))
    _diaper(E, big([(5.6, 3.0), (14.6, 3.0)]), fine)
    for x in (5.6, 14.6):
        _great(E, x, 3.0, 17.0, 21.4, fine)
    F = Wall(M, S, (4.34, v1), (20.5, v1))
    F.plate(shapely.box(0, S.low, F.L, LODGE), 0, -.4, BLANK)
    for x in np.arange(2, F.L, 4):
        for a, b in ((2, 4.2), (8.4, 11.6)):
            g = _arched(x, 1.3, a, b, 5)
            F.flat(g, .03, GLASS)
            F.plate(g.buffer(.2).difference(g), .14, 0, TRIM)
    F.ledge(LODGE, .5, .3)
    F.ledge(HALL + .75, .5, .3)
    for W, x0, x1 in ((West, .6, West.L - .5), (South, .5, South.L - .5), (E, .5, E.L)):
        _lace(W, x0, x1, fine)
    for u, v in ((-.1, v0 - .1), (-.1, v1 + .1), (N - .3, v0 - .1)):
        _corner(M, S, u, v, fine)
    # canal and court
    can = [(20.5, 36.8), (20.5, 38.6), (63.9, 39.6), (101.8, 41.3), (141.9, 42.9), (142.4, 26.5)]
    for p, q in zip(can, can[1:]):
        _rows(M, S, p, q, fine)
    court = [(110.0, 26.5), (110.0, 16.4), (76.5, 16.3), (26.5, 15.8), (26.3, -19.2), (77.2, -18.7)]
    _rows(M, S, (142.4, 26.5), (110.0, 26.5), fine)
    for i, (p, q) in enumerate(zip(court, court[1:])):
        _rows(M, S, p, q, fine, i in (1, 2, 3, 4), hue=(K.BRICK, "#b27a62", 0) if i > 2 else None)
    G = Wall(M, S, (77.2, v0 + 18.2), (77.2, v0))
    G.plate(shapely.Polygon([(0, EAVE - .2), (G.L - .9, EAVE - .2), (9.3, EAVE + 4.6)]), .02, 0, BLANK)
    _roofs(M, S)
    _paper_gate(M, S, fine)


def raise_(M, S, fine: bool) -> None:
    {"b": _basilica, "c": _campanile, "p": _palace}[S.style["name"].split()[-1][0].lower()](M, S, fine)

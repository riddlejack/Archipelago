"""Three monuments of Rome. The Trevi fountain, which is the whole south front of a palace with rocks, sea horses and a wide pool before it; the Vittoriano, a hill of white
marble in stairs and terraces under a curved colonnade; and Castel Sant'Angelo, an emperor's round tomb that became the popes' castle. Plans are the map's outlines, heights the known ones."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..buildings import ACCENT, BLANK, BRICKS, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM
from ..gothic import Wall, quad, saint, wearing

TREVI, ALTAR, CASTLE = "Trevi Fountain", "Altare della Patria", "Castel Sant'Angelo"
ROWS = [
    dict(name=TREVI, at=(41.90114, 12.48332), front=(41.9010639, 12.4832494), way=-19.453),
    dict(name=ALTAR, at=(41.89459, 12.48306), front=(41.8953652, 12.4827264), way=162.279, level="front"),
    dict(name=CASTLE, at=(41.90303, 12.46636), front=(41.902638, 12.4663807), way=-2.301),
]
BRONZE, WATER = "#5e7b6b", "#8ec0bf"  # (dark metal turns black in the page: old bronze is laid as paint)

# where the Trevi's rocks meet the water, along the front: (u, v)
SHORE = [(-.1, -21), (-3, -20.5), (-5.4, -17.6), (-4.6, -15), (-2.9, -12.6), (-5, -10), (-7.6, -12.3), (-9.5, -11.5), (-10.4, -7.6), (-10.2, -4.4), (-8.7, -3.2), (-10.9, 0), (-10.2, 2.2), (-8.7, 4.3), (-10.4, 6), (-11.8, 6),
         (-12.2, 8.4), (-11.1, 11.8), (-9, 13.2), (-8.6, 14.9), (-5, 15), (-1.6, 16.8), (-2.6, 19), (-.1, 20)]
POOL = [(-.1, -18.6), (-9, -17.6), (-13, -16.6), (-15.8, -14.8), (-18.6, -12.8), (-20.3, -10.3), (-20.9, -7.9), (-20.9, 9.4), (-20.1, 12.7), (-18.9, 14.6), (-17.2, 15.9), (-13, 17.6), (-9, 18.8), (-.1, 19)]
HOUSE = [(0, -24.9), (0, 24.9), (20.5, 25.3), (20.7, 27.3), (25.9, 27.8), (26.5, 19.1), (35.2, 21.9), (35.9, 8), (24.9, 7.7), (24.4, -8), (26.6, -8), (26.7, -24.9)]
# (the spur to the middle of the pool says that the map's own fountain and its god are here already; it is too thin to count as ground that is built on)
SQUARE = [HOUSE[0], (0, .1), (-15.5, .1), (-15.5, .95), (0, .95), *HOUSE[1:]]
HILL = [(9.8, -19.1), (-2.6, -19.2), (-2.6, -23.7), (2.4, -23.7), (2.4, -20), (9.8, -20), (28, -20), (29.6, -26), (33.2, -31.6), (36.9, -35), (36.9, -57.6), (72, -57.5), (81.1, -57.5), (81.2, -63.6), (106.7, -63.2),
        (107, -75.7), (130.1, -75.9), (130.1, -73.2), (157.8, -73), (157.7, -63), (159.9, -63), (158.5, -36), (153.8, -36.6), (137.7, -38), (137.7, -15.3), (136.5, -2.3), (136.9, 2.7), (134.5, 42.6), (140.8, 43.3), (139.3, 48.6),
        (146, 49), (141.6, 69.6), (139.7, 70), (101.4, 69.5), (101.4, 64), (77.5, 64), (77.5, 57), (36.9, 57), (36.9, 35), (33.2, 31.6), (29.6, 26), (28, 20), (9.8, 20), (2.4, 20), (2.4, 23.7), (-2.6, 23.7), (-2.6, 19.2), (9.8, 19.1)]
FORT = [(0, -31.9), (0, 31.7), (-3.9, 32.8), (-9.7, 34.6), (-11.2, 40.9), (-10.1, 48.3), (-4.1, 53.1), (4.2, 53.3), (9.9, 50), (12.1, 43.1), (74.1, 42.5), (76.7, 58), (86.4, 62.4), (98.6, 61.4), (106.8, 53.4), (110.1, 41.8),
        (104.8, 31.9), (88.7, 28.1), (88.6, -30.6), (103.1, -35.3), (106.8, -45.4), (104.5, -56.7), (98.4, -63.2), (87.3, -63.6), (76.9, -58.8), (72.9, -45.1), (13.2, -43.9), (9.8, -55.4), (2.3, -58.2), (-6, -55.6), (-11.5, -46.9),
        (-11.2, -39.2), (-9.7, -35.3)]



def wear(which: str) -> dict:
    if which == CASTLE:
        return {BLANK: (K.BRICK, "#b48f6e", 0), TRIM: (K.STONE, "#d3c6ad", 5.1), BRICKS: (K.RUBBLE, "#a3917a", .5), PITCHED: (K.TILE, "#a5674a", .24), LEVEL: (K.BRICK, "#ac8d70", 0), GLASS: (K.PANE, "#20252a", 0),
                IRON: (K.PLASTER, "#23211f", 0), TIMBER: (K.WOOD, "#4c3828", .3), SHEET: (K.PLASTER, BRONZE, 0), ACCENT: (K.PLASTER, "#cdb594", 0), GILT: (K.GOLD, "#c9a040", 0)}
    if which == ALTAR:
        return {BLANK: (K.STONE, "#e9e6df", 1.0), TRIM: (K.STONE, "#efece6", 5.1), BRICKS: (K.STONE, "#e2ded5", 1.0), PITCHED: (K.STONE, "#dedad1", .8), LEVEL: (K.STONE, "#d9d5cc", .9), GLASS: (K.PANE, "#20252a", 0),
                IRON: (K.PLASTER, "#2c2f2d", 0), TIMBER: (K.PLASTER, "#7a5a34", 0), SHEET: (K.PLASTER, BRONZE, 0), ACCENT: (K.PLASTER, WATER, 0), GILT: (K.GOLD, "#c79c3c", 0)}
    return {BLANK: (K.STONE, "#ddd3c1", .75), TRIM: (K.STONE, "#e6ddcd", 5.1), BRICKS: (K.STONE, "#ddd3c1", 5.1), PITCHED: (K.TILE, "#a5674a", .24), LEVEL: (K.STONE, "#cfc5b3", .9), GLASS: (K.PANE, "#20252a", 0),
            IRON: (K.PLASTER, "#2b2824", 0), TIMBER: (K.PLASTER, "#93a196", 0), SHEET: (K.PLASTER, "#eef3f1", 0), ACCENT: (K.PLASTER, WATER, 0), GILT: (K.GOLD, "#c9a040", 0)}


def ground(which: str) -> list:
    return {TREVI: SQUARE, ALTAR: HILL, CASTLE: FORT}[which]


def raise_(M, S, fine: bool) -> None:
    {TREVI: _trevi, ALTAR: _altar, CASTLE: _castle}[S.style["name"]](M, S, fine)


# ------------------------------------------------------------------------------------------------ tools of all three

def _ring(pts) -> list:
    """An outline the way walls run: left to right seen from outside."""
    p = [tuple(map(float, q)) for q in pts]
    return p if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) < 0 else p[::-1]


def _out(pts, far: float) -> list:
    """The same outline, `far` metres farther out."""
    p = np.array(_ring(pts))
    return [tuple(q) for q in p + o.mitre(p, True) * far]


def _block(M, S, pts, y0, y1, kind=BLANK, top=LEVEL) -> None:
    o.slab(M, [S.w(*q) for q in pts], S.y + y0, S.y + y1, kind, top)


def _bar(M, S, u0, u1, v0, v1, y0, y1, kind=BLANK, top=None) -> None:
    _block(M, S, [(u0, v0), (u0, v1), (u1, v1), (u1, v0)], y0, y1, kind, kind if top is None else top)


def _short(pts, closed=True) -> list:
    """The same line in lengths of at most 15 m: soot.py takes ten times as long over longer ones."""
    out = []
    for p, q in zip(pts, [*pts[1:], pts[0]] if closed else pts[1:]):
        n = math.ceil(math.dist(p, q) / 15)
        out += [(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n) for i in range(n)]
    return out if closed else [*out, pts[-1]]


def _mould(M, S, pts, y, profile, closed=True, kind=TRIM) -> None:
    """A shape drawn along an outline of the plan: (metres out, metres over y)."""
    o.moulding(M, [S.w(*q) for q in _short(_ring(pts) if closed else pts, closed)], [(a, S.y + y + b) for a, b in profile], closed, kind)


def _crown(M, S, pts, y, h, far, closed=True, kind=TRIM) -> None:
    """A cornice whose top is at y."""
    _mould(M, S, pts, y, [(0, -h), (far * .3, -h), (far * .35, -h * .62), (far * .8, -h * .42), (far, -h * .38), (far, 0), (-.2, .02)], closed, kind)


def _rail(M, S, pts, y, h=1.05, closed=False, near_=False) -> None:
    o.balustrade(M, [S.w(*q) for q in pts], S.y + y, h, closed, M.fine, near_=near_)


def _stairs(M, S, u0, u1, v0, v1, y0, y1, rise=.17, foot=None, kind=LEVEL) -> None:
    """Steps that climb from u0 to u1; `foot`: how far down their cheeks go."""
    n = max(2, round(abs(y1 - y0) / (rise if M.fine else rise * 5)))
    way = (-S.e[0], 0, -S.e[1])
    side = (-S.e[1], 0, S.e[0])
    P = lambda u, v, y: (*(q := S.w(u, v))[:1], S.y + y, q[1])
    foot = y0 if foot is None else foot
    cut = np.linspace(v0, v1, math.ceil((v1 - v0) / 3.8) + 1)  # (soot.py is quick with what is under 4 m)
    for i in range(n):
        a, b = u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n
        lo, hi = y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n
        quad(M, [P(a, v0, lo), P(a, v1, lo), P(a, v1, hi), P(a, v0, hi)], way, TRIM)
        for x, z in zip(cut, cut[1:]):
            quad(M, [P(a, x, hi), P(a, z, hi), P(b, z, hi), P(b, x, hi)], (0, 1, 0), kind)
        for v, k in ((v0, -1), (v1, 1)):
            quad(M, [P(a, v, foot), P(b, v, foot), P(b, v, hi), P(a, v, hi)], (side[0] * k, 0, side[2] * k), BLANK)


def _tubes(M, parts, c, y, way, h, kind=SHEET, sides=8) -> None:
    """A living thing put together from round limbs: each is a line of points (across, up, ahead) and its half breadths there, (across, the other way). `h` metres to one of its measure."""
    f = np.array(way, float) / math.hypot(*way)
    g = np.array([-f[1], f[0]])
    t_ = np.arange(sides + 1) * o.TAU / sides
    for pts, radii in parts:
        p = np.array(pts, float)
        r = np.array([q if np.ndim(q) else (q, q) for q in radii], float)
        if sides > 9 and len(p) > 2:  # bent smoothly from one point to the next
            p, r = _bent(p), _bent(r)
        t = np.gradient(p, axis=0)
        t /= np.maximum(np.linalg.norm(t, axis=1), 1e-9)[:, None]
        p = np.concatenate([[p[0] - t[0] * r[0, 1] * .6], p, [p[-1] + t[-1] * r[-1, 1] * .6]])  # round ends
        r, t = np.concatenate([[r[0] * .04], r, [r[-1] * .04]]), np.concatenate([t[:1], t, t[-1:]])
        side = np.array([1.0, 0, 0]) if abs(t[:, 0]).max() < .8 else np.array([0, 0, 1.0])
        a = side - t * (t @ side)[:, None]
        a /= np.linalg.norm(a, axis=1)[:, None]
        b = np.cross(t, a)
        P = p[:, None] + a[:, None] * (np.cos(t_)[None] * r[:, :1])[..., None] + b[:, None] * (np.sin(t_)[None] * r[:, 1:])[..., None]
        N = a[:, None] * (np.cos(t_)[None] / np.maximum(r[:, :1], 1e-4))[..., None] + b[:, None] * (np.sin(t_)[None] / np.maximum(r[:, 1:], 1e-4))[..., None]
        N /= np.maximum(np.linalg.norm(N, axis=2), 1e-9)[..., None]
        N[0], N[-1] = -t[0], t[-1]
        turn = lambda q: np.stack([g[0] * q[..., 0] + f[0] * q[..., 2], q[..., 1], g[1] * q[..., 0] + f[1] * q[..., 2]], -1)
        W, V = turn(P) * h + (c[0], y, c[1]), turn(N)
        k = len(p) // 2 - 1
        x = np.cross(W[k + 1, 0] - W[k, 0], W[k + 1, 1] - W[k, 0])
        o.sheet(M, *((W, V) if x @ V[k, 0] > 0 else (W[:, ::-1], V[:, ::-1])), kind)


def _bent(p, n=3):
    q = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    s = np.arange(n)[:, None] / n
    got = [.5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s ** 2 + (3 * b - a - 3 * c + d) * s ** 3) for a, b, c, d in zip(q, q[1:], q[2:], q[3:])]
    return np.concatenate([*got, p[-1:]])


HIND = [[(.056, .44, -.17), (.060, .27, -.125), (.060, .175, -.235), (.060, .045, -.215), (.060, .015, -.18)], [(-.056, .44, -.15), (-.060, .28, -.075), (-.060, .175, -.150), (-.060, .045, -.105), (-.060, .015, -.07)]]
FORE = [[(.054, .44, .15), (.056, .31, .27), (.056, .20, .235), (.056, .12, .215), (.056, .09, .24)], [(-.054, .44, .16), (-.056, .35, .30), (-.056, .24, .33), (-.056, .16, .30), (-.056, .13, .32)]]
LEG = [(.052, .085), (.038, .044), .024, .018, .026]


def _horse(M, c, y, h, way, rear=0.0, kind=SHEET, sea=False, turn=0.0, sides=10) -> None:
    """A horse that lifts its forelegs, h high with a rider's height over it; `rear`: how far its body tips up; `sea`: from the ribs back it is a fish; `turn` of its head."""
    k, s = math.cos(rear), math.sin(rear)
    tip = lambda pts: [(x + turn * max(z - .16, 0) * (w > .55), .44 + (w - .44) * k + (z + .17) * s, -.17 + (z + .17) * k - (w - .44) * s) for x, w, z in pts]
    parts = [(tip([(0, .47, -.25), (0, .475, -.15), (0, .455, -.02), (0, .465, .11), (0, .50, .19)]), [(.07, .075), (.10, .105), (.098, .10), (.096, .115), (.06, .08)]),
             (tip([(0, .52, .15), (0, .62, .235), (0, .72, .285), (0, .765, .29)]), [(.068, .115), (.050, .088), (.040, .066), (.036, .050)]),
             (tip([(0, .770, .275), (0, .725, .325), (0, .675, .365), (0, .625, .405), (0, .600, .420)]), [(.036, .044), (.040, .056), (.028, .038), (.023, .027), (.026, .026)]),
             (tip([(0, .59, .10), (0, .70, .19), (0, .80, .245), (0, .81, .30)]), [(.014, .045), (.018, .05), (.018, .035), (.010, .02)]),
             *((tip([(e * .022, .765, .285), (e * .028, .825, .288)]), [.013, .004]) for e in (-1, 1)), *((tip(q), LEG) for q in FORE)]
    if sides > 12:  # locks of its mane, eyes, nostrils and hooves, for one that people stand before
        for i, (y_, z) in enumerate(((.83, .265), (.80, .235), (.755, .205), (.705, .175), (.65, .14), (.60, .10))):
            for e in (-1, 1):
                parts.append((tip([(0, y_, z), (e * .045, y_ + .012, z - .012), (e * .068, y_ - .045, z - .02 + .02 * (i % 2)), (e * .058, y_ - .10, z - .045)]), [.014, .020, .017, .005]))
        parts += [(tip([(e * .034, .728, .335), (e * .034, .722, .347)]), [.011, .011]) for e in (-1, 1)] + [(tip([(e * .016, .612, .428), (e * .017, .604, .434)]), [.009, .008]) for e in (-1, 1)]
        parts += [(tip([q[-1], (q[-1][0], q[-1][1] - .035, q[-1][2] + .025)]), [.022, (.032, .034)]) for q in FORE]
    if sea:
        parts.append(([(0, .46, -.10), (0, .38, -.28), (.05, .24, -.46), (.12, .20, -.62), (.14, .32, -.74), (.08, .46, -.72)], [(.10, .11), (.095, .10), (.075, .08), (.055, .055), (.035, .04), (.02, .02)]))
        parts += [([(.08, .45, -.72), (.08 + e * .13, .56, -.74)], [(.05, .02), (.012, .008)]) for e in (-1, 1)]
    else:
        parts += [(q, LEG) for q in HIND] + [([(0, .53, -.25), (0, .48, -.34), (0, .34, -.38), (0, .20, -.36)], [.024, .035, .04, .012])]
    _tubes(M, parts, c, y, way, h, kind, sides if M.fine else 5)


def _piece(M, name, c, y, h, way, keep) -> None:
    """Those faces of a figure of the library whose corners `keep` says yes to: (how high, how far from its middle), both in its own heights."""
    k = len(M.T)
    o.carved(M, name, c, y, tuple(way), (h, h, h))
    ok = {i: keep((M.P[i][1] - y) / h, math.hypot(M.P[i][0] - c[0], M.P[i][2] - c[1]) / h) for t in M.T[k:] for i in t}
    M.T[k:] = [t for t in M.T[k:] if all(ok[i] for i in t)]


def _wings(M, c, y, h, way, kind=SHEET, spread=.44) -> None:
    """Two wings behind somebody h high who stands at c: feathers in three rows, cut out of thin plates."""
    f = np.array(way, float) / math.hypot(*way)
    g = np.array([-f[1], f[0]])
    for e in (-1, 1):
        P = lambda x, v, z: (c[0] + (g[0] * e * x - f[0] * z) * h, y + v * h, c[1] + (g[1] * e * x - f[1] * z) * h)
        for row, (long, back) in enumerate(((.60, .15), (.40, .13), (.20, .11))):
            n = 7 if M.fine else 3
            for i in range(n):
                a, b = i / n, (i + 1) / n
                top = lambda t: (.05 + spread * t, .78 + .56 * math.sin(t * 1.45))
                (x0, y0), (x1, y1) = top(a), top(b)
                l, lean = long * (.55 + .45 * ((a + b) / 2)), .20 * (a + b) / 2
                q = [(x0 - .015, y0), (x1 + .015, y1), (x1 + lean * l + .02, y1 - l * .88), ((x0 + x1) / 2 + lean * l, y0 / 2 + y1 / 2 - l), (x0 + lean * l - .016, y0 - l * .86)]
                for s in (1, -1):
                    quad(M, [P(u, v, back + .10 * (a + b) / 2 + .006 * (i % 2) - s * .005) for u, v in q], (f[0] * s, 0, f[1] * s), kind)


def _victory(M, c, y, h, way, kind=SHEET, seed=1) -> None:
    """Somebody with wings."""
    with wearing(M, TRIM=M.wear[kind]):
        saint(M, c, y, h, way, seed, "f" if M.fine else "t")
    _wings(M, c, y, h, way, kind)


def _quadriga(M, c, y, h, way) -> None:
    """A bronze chariot with four horses abreast that rear apart, and a winged one who drives. h is as high as she reaches."""
    f = np.array(way, float) / math.hypot(*way)
    g = np.array([-f[1], f[0]])
    at = lambda x, z: np.array(c) + g * x * h + f * z * h
    for i, x in enumerate((-.39, -.14, .14, .39)):
        _horse(M, at(x * .82, .26), y, h * .86, f + g * x * .55, (.42, .30, .34, .46)[i], turn=.4 * x)
    n = 14 if M.fine else 6
    q = at(0, -.30)
    a0 = math.atan2(f[1], f[0]) - 1.9
    for r, k in ((.20, 1), (.185, -1)):  # the car: a shell open to the back
        P = np.array([[(q[0] + r * h * w * math.cos(t), y + v * h, q[1] + r * h * w * math.sin(t)) for t in a0 + np.arange(n + 1) * 3.8 / n][::-k] for v, w in ((.16, .85), (.22, .98), (.40, 1.0), (.44, 1.06))])
        N = np.array([[(k * math.cos(t), 0, k * math.sin(t)) for t in a0 + np.arange(n + 1) * 3.8 / n][::-k]] * 4)
        o.sheet(M, P, N, SHEET)
    M.box(q, f, (.2 * h, .17 * h), y + .13 * h, y + .17 * h, SHEET, under=True)
    for e in (-1, 1):
        o.wheel(M, at(e * .22, -.30), f * e, 0, y + .15 * h, .13 * h, 8, M.fine, SHEET)
        o.wheel(M, at(e * .22, -.30), -f * e, 0, y + .15 * h, .13 * h, 0, False, SHEET)
    _victory(M, q, y + .17 * h, .62 * h, f)


def _shaft(M, c, y0, y1, r, flutes=20) -> None:
    """A fluted shaft that thins toward its head, with the light in every hollow."""
    n = flutes * (4 if M.fine else 1)
    t = -np.arange(n + 1) * o.TAU / n
    deep = .075 * np.abs(np.sin(t * flutes / 2)) if M.fine else 0 * t
    lean = .62 * np.sin(t * flutes) if M.fine else 0 * t  # which way a hollow's side looks, from straight out
    H = y1 - y0
    P = np.array([[(c[0] + r * w * k * math.cos(a), y0 + H * v, c[1] + r * w * k * math.sin(a)) for a, k in zip(t, 1 - deep)] for v, w in ((0, 1), (.36, .985), (1, .86))])
    N = np.array([[(math.cos(a + b), 0, math.sin(a + b)) for a, b in zip(t, lean)]] * 3)
    x = np.cross(P[1, 0] - P[0, 0], P[1, 1] - P[0, 0])
    o.sheet(M, *((P, N) if x @ N[0, 0] > 0 else (P[:, ::-1], N[:, ::-1])), TRIM)


def _column(M, c, y0, y1, r, d) -> None:
    """A fluted Corinthian column of white marble."""
    cap, fine = r * 2.3, M.fine
    M.box(c, d, (r * 1.4, r * 1.4), y0, y0 + r * .37, TRIM)
    o.lathe(M, c, [(r * x, y0 + r * y) for x, y in (o.FOOT if fine else o.FOOT[::5] + o.FOOT[-1:])], 18 if fine else 8, TRIM, crease=1.2)
    _shaft(M, c, y0 + r, y1 - cap, r)
    R, top = r * .86, y1 - cap
    if fine:
        o.carved(M, "fc", c, top, (-d[1], d[0]), (R, cap / 2.5, R))
    o.lathe(M, c, [(R * 1.02, top), (R * 1.05, top + cap * .3), (R * 1.14, top + cap * .55), (R * 1.36, top + cap * .8), (R * 1.44, top + cap * .98)], 14 if fine else 6, TRIM, crease=1.2)


def _corbels(M, S, pts, y, h, far, step=1.5, closed=True, kind=BLANK, stone=TRIM) -> list:
    """What throws a parapet out over a wall: brackets of stone in three steps with small arches from one to the next. y is their foot, h their height. Gives the outline that they carry."""
    q = _out(pts, far) if closed else [tuple(v) for v in np.array(pts) + o.mitre(np.array(pts, float)) * far]
    for a, b in zip(q, q[1:] + q[:1] if closed else q[1:]):
        W = Wall(M, S, a, b)
        if W.L < .4:
            continue
        if not M.fine:
            quad(M, [W.P(0, y + h * .3, -far), W.P(W.L, y + h * .3, -far), W.P(W.L, y + h * .7, 0), W.P(0, y + h * .7, 0)], (*W.face[:1], -.7, W.face[2]), kind)
            quad(M, [W.P(0, y + h * .7, 0), W.P(W.L, y + h * .7, 0), W.P(W.L, y + h, 0), W.P(0, y + h, 0)], W.face, kind)
            continue
        n = max(1, round(W.L / step))
        s = W.L / n
        r = min(s * .36, h * .5)
        for i in range(n):
            W.plate(shapely.box(s * i, y + h * .55, s * (i + 1), y + h).difference(shapely.Point(s * (i + .5), y + h * .55).buffer(r, quad_segs=3)), 0, -far, kind)
            for lo, hi, out in ((0, .24, .34), (.2, .42, .68), (.38, .6, 1.0)):
                W.box(s * i - s * .13 + (i == 0) * s * .13, s * i + s * .13, y + h * lo, y + h * hi, -far, far * (out - 1) - .03, stone)
    return q


def _merlons(M, S, pts, y, h, step=2.4, thick=.6, closed=True, kind=BLANK) -> None:
    o.battlements(M, [S.w(*q) for q in (_ring(pts) if closed else pts)], S.y + y, h, thick, closed, kind, step, M.fine, proud=.02)


def _pierce(W: Wall, x0, x1, y0, y1, holes, z=0.0, back=-.5, kind=BLANK) -> None:
    """A wall with square openings (x0, x1, y0, y1) cut into it, laid in level strips."""
    f, d = W.face, W.d
    cuts = sorted({y0, y1, *(y for q in holes for y in q[2:] if y0 < y < y1)})
    for lo, hi in zip(cuts, cuts[1:]):
        x = x0
        for a, b in sorted((q[0], q[1]) for q in holes if q[2] < hi - .001 and q[3] > lo + .001) + [(x1, x1)]:
            if a - x > .001:
                quad(W.M, [W.P(x, lo, z), W.P(a, lo, z), W.P(a, hi, z), W.P(x, hi, z)], f, kind)
            x = b
    for a, b, lo, hi in holes:
        for q, n in (([(a, lo), (a, hi)], (d[0], 0, d[1])), ([(b, lo), (b, hi)], (-d[0], 0, -d[1])), ([(a, lo), (b, lo)], (0, 1, 0)), ([(a, hi), (b, hi)], (0, -1, 0))):
            quad(W.M, [W.P(*q[0], z), W.P(*q[1], z), W.P(*q[1], back), W.P(*q[0], back)], n, kind)


def _hole(W: Wall, x, w, y0, y1, deep=.5, glass=GLASS, bars=True, frame=.22, sill=True) -> None:
    """What fills a square opening of a wall: glass far back, its bars, and a frame of stone round it."""
    W.flat(shapely.box(x - w / 2, y0, x + w / 2, y1), -deep + .02, glass)
    if bars and W.M.fine:
        W.box(x - .04, x + .04, y0, y1, -deep, -deep + .09, TIMBER)
        for v in np.linspace(y0, y1, 4)[1:3]:
            W.box(x - w / 2, x + w / 2, v - .03, v + .03, -deep, -deep + .08, TIMBER)
    if frame:
        g = shapely.box(x - w / 2, y0, x + w / 2, y1)
        W.plate(shapely.box(x - w / 2 - frame, y0, x + w / 2 + frame, y1 + frame).difference(g), .09, 0, TRIM)
        if sill:
            W.box(x - w / 2 - frame - .1, x + w / 2 + frame + .1, y0 - .22, y0, 0, .22, TRIM)


def _plain(M, S, p, q, y0, y1, rows, step, w=1.2, deep=.45, bars=True, frame=.2) -> None:
    """A plain side of a house: windows `w` broad in `rows` [(foot, head)], one to every `step` metres."""
    W = Wall(M, S, p, q)
    n = int((W.L - 1.5) / step)
    if n < 1 or not M.fine:
        W.flat(shapely.box(0, y0, W.L, y1), 0, BLANK)
        if n > 0:
            for a, b in rows:
                for i in range(n):
                    x = W.L / 2 + (i - (n - 1) / 2) * step
                    W.flat(shapely.box(x - w / 2, a, x + w / 2, b), .03, GLASS)
        return
    H = [(W.L / 2 + (i - (n - 1) / 2) * step, a, b) for a, b in rows for i in range(n)]
    _pierce(W, 0, W.L, y0, y1, [(x - w / 2, x + w / 2, a, b) for x, a, b in H], 0, -deep)
    for x, a, b in H:
        _hole(W, x, w, a, b, deep, bars=bars, frame=frame)


def _crowd(M, c, y, h, way, n=3, kind=TRIM, seed=0) -> None:
    """A group of figures that lean together round one that stands higher."""
    f = np.array(way, float) / math.hypot(*way)
    g = np.array([-f[1], f[0]])
    with wearing(M, TRIM=M.wear[kind]):
        for i, (x, z, k) in enumerate(((0, 0, 1), (-.26, .12, .72), (.27, .10, .76), (.02, .24, .6), (-.12, -.22, .8))[:n]):
            saint(M, np.array(c) + g * x * h + f * z * h, y, h * k, f + g * x * 1.6, seed + i, "f" if M.fine else "t")


# ------------------------------------------------------------------------------------------------ the Trevi fountain

MID, FACE = 12.1, 1.0  # half the breadth of the middle part, and how far it stands out before the wings
ORDER = 4.5, 18.6, 21.2  # the foot of the great columns, their top, and the top of what they carry
PLACES = (-10.9, -5.25, 5.25, 10.9)
SPRING, BOW = 12.25, 3.4  # the great niche: where its vault starts, and its half breadth
CARVING = "#efe9dd"  # the figures were cut from a whiter stone than the rest


def _trevi(M, S, fine) -> None:
    W = Wall(M, S, (-FACE, -MID), (-FACE, MID))
    _middle(M, S, W, fine)
    for e in (-1, 1):
        _side(M, S, e, fine)
    _behind(M, S, fine)
    _rocks(M, S, fine)
    _pool(M, S, fine)
    _sea(M, S, fine)


def _middle(M, S, W, fine) -> None:
    """The triumphal arch in the middle of the front: four great columns, the niche of the sea, a niche and a relief at each side, and an attic with four figures and a coat of arms."""
    foot, top, over = ORDER
    m = MID
    arch = shapely.union_all([shapely.box(m - BOW, foot + .6, m + BOW, SPRING), shapely.Point(m, SPRING).buffer(BOW, quad_segs=10 if fine else 4).intersection(shapely.box(0, SPRING, 99, 99))])
    sides = [m + e * 8.07 for e in (-1, 1)]
    holes = [shapely.box(x - 1.45, foot + 1.1, x + 1.45, foot + 6.2) for x in sides]
    W.plate(shapely.box(0, 0, W.L, over).difference(shapely.union_all([arch, *holes])), 0, -1.3)
    for e, p, q in ((-1, (0, -MID), (-FACE, -MID)), (1, (-FACE, MID), (0, MID))):
        Wall(M, S, p, q).flat(shapely.box(0, 0, FACE, 25.2), 0, BLANK)
    # the foot it stands on
    W.box(0, W.L, 0, foot - .45, 0, .35, BLANK)
    W.ledge(foot, .45, .62)
    W.ledge(.9, .5, .5)
    for v in PLACES:
        x = v + m
        W.box(x - 1.12, x + 1.12, 0, foot - .5, 0, 1.95, BLANK)
        W.box(x - 1.24, x + 1.24, foot - .5, foot, 0, 2.08, TRIM)
        W.box(x - 1.24, x + 1.24, .5, 1.0, 0, 2.08, TRIM)
        o.column(M, W.P(x, 0, .98)[::2], S.y + foot, S.y + top, .78, "corinthian", W.d, fine=fine)
        for k in (-1, 1) if fine else ():  # flat ones behind it look out at both its sides
            o.pilaster(M, W.a, W.d, x + k * .55, 1.0, S.y + foot, S.y + top, .24)
        W.box(x - .84, x + .84, top, over - .9, 0, 1.75, TRIM)
        W.box(x - 1.0, x + 1.0, over, over + .55, 0, 1.95, TRIM)
        W.box(x - .78, x + .78, over + .55, 25.2, 0, .55, BLANK)
        with wearing(M, TRIM=(K.STONE, CARVING, 5.1)):
            saint(M, W.P(x, 0, 1.2)[::2], S.y + over + .55, 3.3, W.n, int(v) + 12, "n" if fine else "t")
    path = [(0, 0)] + [(x + k * .86, z) for v in PLACES for x in [v + m] for k, z in ((-1, 0), (-1, 1.77), (1, 1.77), (1, 0))] + [(W.L, 0)]
    o.entablature(M, [W.P(x, 0, z + .04)[::2] for x, z in path], S.y + top, over - top, 0.0, dentils=fine, fine=fine)
    # the great niche
    _niche(M, S, fine)
    for a, b, z in ((BOW, BOW + .95, .16), (BOW + .10, BOW + .78, .30), (BOW + .22, BOW + .58, .40)) if fine else ((BOW, BOW + .95, .25),):
        ring = shapely.Point(m, SPRING).buffer(b, quad_segs=10).difference(shapely.Point(m, SPRING).buffer(a, quad_segs=10)).intersection(shapely.box(0, SPRING, 99, 99))
        W.plate(ring, z, 0, TRIM)
    if fine:  # a garland on it, and a shell for its keystone
        for t in np.linspace(.08, math.pi - .08, 27):
            c = W.P(m + (BOW + .4) * math.cos(t), SPRING + (BOW + .4) * math.sin(t), .42)
            o.lathe(M, c[::2], [(0, c[1] - .17), (.15, c[1] - .08), (.17, c[1] + .02), (0, c[1] + .19)], 5, TRIM, crease=3)
    W.box(m - .42, m + .42, SPRING + BOW - .15, SPRING + BOW + 1.05, 0, .62, TRIM)
    # at each side a niche with somebody in it, and a relief over it
    for x, seed in zip(sides, (4, 1)):
        g = shapely.box(x - 1.45, foot + 1.1, x + 1.45, foot + 6.2)
        W.flat(g, -1.28, BLANK)
        W.plate(g.buffer(.22, join_style="mitre").difference(g), .1, 0, TRIM)
        with wearing(M, TRIM=(K.STONE, CARVING, 5.1)):
            W.box(x - .9, x + .9, foot + 1.1, foot + 1.55, -1.2, -.1, TRIM)
            saint(M, W.P(x, 0, -.55)[::2], S.y + foot + 1.55, 4.1, W.n, seed, "n" if fine else "t")
            f = shapely.box(x - 1.5, SPRING + .55, x + 1.5, top - 1.75)
            W.plate(f.buffer(.28, join_style="mitre").difference(f), .2, 0, TRIM)
            W.plate(f.buffer(.16, join_style="mitre").difference(f.buffer(.03, join_style="mitre")), .27, .2, TRIM)
            for i, (dx, k, hi) in enumerate(((0, 1, 2.9), (-.85, 1, 2.5), (.85, -1, 2.6), (-.4, -1, 1.9), (.45, 1, 1.8)) if fine else ()):
                o.carved(M, f"f{(i + seed) % 6}", W.P(x + dx, 0, .05 + .05 * i)[::2], S.y + SPRING + .6, tuple(W.n), (hi * k, hi, hi * .55))
        W.ledge(foot + 7.75, .3, .34, x - 1.85, x + 1.85)  # the lesser order's beam runs on between the columns
        W.box(x - 1.85, x + 1.85, foot + 6.75, foot + 7.45, 0, .12, TRIM)
    # the attic
    W.flat(shapely.box(0, over, W.L, 25.2), 0, BLANK)
    W.box(PLACES[1] + m + .8, PLACES[2] + m - .8, over + .1, 25.2, 0, .34, BLANK)
    a = shapely.box(PLACES[1] + m + 1.2, over + .65, PLACES[2] + m - 1.2, 24.75)
    W.plate(a.difference(a.buffer(-.28, join_style="mitre")), .48, .34, TRIM)
    W.flat(a.buffer(-.28, join_style="mitre"), .365, TRIM)
    for x in sides:
        a = shapely.box(x - 1.6, over + .75, x + 1.6, 24.7)
        W.plate(a.difference(a.buffer(-.22, join_style="mitre")), .12, 0, TRIM)
    path = [(0, 0)] + [(x + k * .82, z) for v in PLACES for x in [v + m] for k, z in ((-1, 0), (-1, .55), (1, .55), (1, 0))] + [(W.L, 0)]
    path = [(x, max(z, .34) if PLACES[1] + m < x < PLACES[2] + m else z) for x, z in path]
    o.cornice(M, [W.P(x, 0, z)[::2] for x, z in path], S.y + 25.7, .75, .6)
    W.box(0, W.L, 25.2, 25.68, -1.3, 0, BLANK)
    for p, q in ((0, PLACES[1] + m), (PLACES[2] + m, W.L)):
        if fine:
            o.balustrade(M, [W.P(p + .3, 0, -.1)[::2], W.P(q - .3, 0, -.1)[::2]], S.y + 25.7, 1.25, near_=True, every=3)
        for x in (p + .5, q) if p == 0 else (p, q - .5):
            W.box(x - .6, x + .6, 25.68, 27.1, -.5, .3, TRIM)
    W.box(PLACES[1] + m, PLACES[2] + m, 25.68, 26.6, -.7, .1, BLANK)
    W.box(PLACES[1] + m - .1, PLACES[2] + m + .1, 26.6, 26.9, -.8, .25, TRIM)
    back = Wall(M, S, (.3, MID), (.3, -MID))
    back.flat(shapely.box(0, 21, back.L, 25.68), 0, BLANK)
    with wearing(M, TRIM=(K.STONE, CARVING, 5.1)):
        W.box(m - 1.7, m + 1.7, 26.9, 27.3, -.7, .5, TRIM)
        o.arms(M, W.P(m, 0, .1)[::2], S.y + 27.1, 3.9, tuple(W.n), fine)
        W.box(m - .75, m + .75, 27.2, 30.2, -.25, .1, TRIM)
        for e in (-1, 1):
            c = W.P(m + e * 1.95, 0, .3)[::2]
            _victory(M, c, S.y + 26.9, 2.9, W.n - W.d * e * .7, TRIM, 2 + e)


def _niche(M, S, fine) -> None:
    """The hollow half round behind the sea god: a wall, columns with scrolls before it, a beam that follows it, and a vault in lozenges."""
    r, u0, foot = BOW, -FACE + .02, ORDER[0] + .6
    n = 20 if fine else 8
    A = np.linspace(0, math.pi, n + 1)
    P = lambda a, y, k=1.0: (*(q := S.w(u0 + r * k * math.sin(a), -r * k * math.cos(a)))[:1], S.y + y, q[1])
    mid = P(0, 0, 0)
    for a, b in zip(A, A[1:]):
        t = (a + b) / 2
        c = P(t, 0)
        quad(M, [P(a, foot), P(b, foot), P(b, SPRING), P(a, SPRING)], (mid[0] - c[0], 0, mid[2] - c[2]), BLANK)
        quad(M, [P(a, foot + .02), P(b, foot + .02), P(b, foot + .02, 0)], (0, 1, 0), LEVEL)
    m, rows = (14, 6) if fine else (8, 3)
    E = lambda i, j, k=1.0: (*(q := S.w(u0 + r * k * math.cos(j) * math.sin(i), -r * k * math.cos(j) * math.cos(i)))[:1], S.y + SPRING + r * k * math.sin(j), q[1])
    eye = np.array(E(math.pi / 2, .5, .1))
    for i in range(m):
        for j in range(rows):
            a, b, lo, hi = math.pi * i / m, math.pi * (i + 1) / m, math.pi / 2 * j / rows, math.pi / 2 * (j + 1) / rows
            C = [E(a, lo), E(b, lo), E(b, hi), E(a, hi)]
            look = eye - np.mean(C, 0)
            if not fine or j == rows - 1:
                quad(M, C, look, TRIM)
                continue
            x, y = (a + b) / 2, (lo + hi) / 2
            put = lambda s, t, k: E(x + (b - a) / 2 * s, y + (hi - lo) / 2 * t, k)
            I, D = [[put(s, t, k) for s, t in ((-.74, -.74), (.74, -.74), (.74, .74), (-.74, .74))] for k in (1.0, 1.055)]
            for q in range(4):
                p = (q + 1) % 4
                quad(M, [C[q], C[p], I[p], I[q]], look, TRIM)
                quad(M, [I[q], I[p], D[p], D[q]], np.mean(I, 0) - np.mean([I[q], I[p]], 0), TRIM)
            with wearing(M, TRIM=(K.STONE, "#a99b84", 5.1)):
                quad(M, D, look, TRIM)
            with wearing(M, TRIM=(K.STONE, CARVING, 5.1)):  # a rose in it
                R = [put(s, t, 1.03) for s, t in ((-.36, 0), (0, -.36), (.36, 0), (0, .36))]
                quad(M, R, look, TRIM)
    q = [S.w(u0 + r * math.sin(a), -r * math.cos(a)) for a in np.linspace(.04, math.pi - .04, n)]
    o.moulding(M, q, [(0, S.y + SPRING - 1.0), (.5, S.y + SPRING - 1.0), (.5, S.y + SPRING - .62), (.44, S.y + SPRING - .6), (.44, S.y + SPRING - .3), (.62, S.y + SPRING - .2), (.66, S.y + SPRING), (0, S.y + SPRING + .02)])
    for a in (.10, .92, math.pi - .92, math.pi - .10):
        c = S.w(u0 + (r - .42) * math.sin(a) + .28 * (abs(a - 1.57) > 1.2), -(r - .42) * math.cos(a))
        o.column(M, c, S.y + foot, S.y + SPRING - 1.0, .33, "ionic", (float(-S.e[1]), float(S.e[0])), fine=fine)


def _side(M, S, e, fine) -> None:
    """A wing of the palace: three windows to a storey between flat columns, a low storey over the great beam."""
    foot, top, over = ORDER
    a, b = (-24.9, -MID) if e < 0 else (MID, 24.9)
    W = Wall(M, S, (0, a), (0, b))
    L, w = W.L, 1.3
    x0, x1 = (0, L - .1) if e < 0 else (.1, L)
    step = (x1 - x0 - w) / 3
    X = [x0 + w / 2 + step * (i + .5) for i in range(3)]
    rows = ((1.6, 3.2), (6.2, 9.1), (12.9, 15.8), (22.05, 23.35))
    _pierce(W, 0, L, 0, 24.2, [(x - .72, x + .72, lo, hi) for x in X for lo, hi in rows], 0, -.55)
    W.ledge(foot, .4, .42)
    W.ledge(1.0, .5, .3)
    W.ledge(11.35, .3, .3)
    W.box(0, L, 10.75, 11.05, 0, .1, TRIM)
    for i in range(4):
        x = x0 + w / 2 + step * i
        W.box(x - w / 2 - .12, x + w / 2 + .12, 0, foot - .4, 0, .42, BLANK)
        W.box(x - w / 2 - .2, x + w / 2 + .2, foot - .4, foot + .02, 0, .62, TRIM)
        o.pilaster(M, W.a, W.d, x, w, S.y + foot, S.y + top, .34)
        W.box(x - w / 2, x + w / 2, over, 23.75, 0, .16, BLANK)
    for x in X:
        for k, (lo, hi) in enumerate(rows):
            _hole(W, x, 1.44, lo, hi, .5, frame=.24 if k else .14, sill=k == 3)
            if k not in (1, 2):
                continue
            for s in (-1, 1):  # flat posts beside it, on the corners of a balcony
                W.box(x + s * 1.12 - .16, x + s * 1.12 + .16, lo, hi + .25, 0, .22, TRIM)
                W.box(x + s * 1.05 - .16, x + s * 1.05 + .16, lo - 1.75, lo - 1.2, 0, .5, TRIM)
            W.box(x - 1.45, x + 1.45, lo - 1.2, lo - .95, 0, .62, TRIM)
            if fine:
                o.balustrade(M, [W.P(x - 1.3, 0, .03)[::2], W.P(x - 1.3, 0, .48)[::2], W.P(x + 1.3, 0, .48)[::2], W.P(x + 1.3, 0, .03)[::2]], S.y + lo - .95, .95, every=9, budget=60)
            W.box(x - 1.42, x + 1.42, hi + .25, hi + .62, 0, .34, TRIM)
            y = hi + .62
            if k == 1:
                g = shapely.Polygon([(x - 1.6, y), (x + 1.6, y), (x, y + .95)])
            else:
                g = shapely.Point(x, y - 1.05).buffer(1.92, quad_segs=9 if fine else 3).intersection(shapely.box(x - 1.6, y, x + 1.6, y + 3))
            W.plate(g, .3, 0, TRIM)
            W.plate(g.difference(g.buffer(-.2, join_style="mitre")), .58, .3, TRIM)
        if fine:
            for s in (-1, 1):  # scrolls and shells beside the little windows of the top storey
                o.carved(M, "fv", W.P(x + s * 1.35, 0, .02)[::2], S.y + 22.2, tuple(W.n), (.42, 1.0, 1.4))
    ends = [(x0, 0), (x1, 0)]
    o.entablature(M, [W.P(x, 0, .36)[::2] for x, _ in ends], S.y + top, over - top, 0.0, dentils=fine, fine=fine, back=.4)
    o.cornice(M, [W.P(x, 0, 0)[::2] for x in (0, L)], S.y + 24.2, .6, .65)


def _behind(M, S, fine) -> None:
    """The rest of the palace: plain walls with rows of windows, under low roofs of tiles."""
    rows = [(1.8, 3.2), (6.2, 8.6), (11.8, 14.0), (17.0, 18.8), (21.6, 22.8)]
    for p, q in zip(HOUSE[1:], HOUSE[2:] + HOUSE[:1]):
        W = Wall(M, S, p, q)
        _plain(M, S, p, q, -1, 24.2, rows, 3.6, 1.2)
        if W.L > 2:
            for y in (4.8, 21.0):
                W.ledge(y, .35, .22)
    o.cornice(M, [S.w(*q) for q in [*HOUSE[1:], HOUSE[0]]], S.y + 24.2, .6, .65)
    A = np.array(HOUSE, float)
    B = A - o.mitre(A, True) * 3.6
    for i in range(len(A)):
        j = (i + 1) % len(A)
        out = o.mitre(A, True)
        far = lambda q, k: S.w(*(A[q] + out[q] * k))
        P = [(*far(i, .6)[:1], S.y + 24.22, far(i, .6)[1]), (*far(j, .6)[:1], S.y + 24.22, far(j, .6)[1]), (*S.w(*B[j])[:1], S.y + 25.5, S.w(*B[j])[1]), (*S.w(*B[i])[:1], S.y + 25.5, S.w(*B[i])[1])]
        quad(M, P, (0, 1, 0), PITCHED)
    M.level([S.w(*q) for q in B], S.y + 25.5, PITCHED)


def _boulders(pts, seed, size=1.5):
    """How far a heap of broken stone stands over its own slope at these spots: round-backed blocks with clefts between them, and smaller ones on those."""
    high = np.zeros(len(pts))
    for k, (s, tall, odd) in enumerate(((size, 1.0, .5), (size * .45, .34, .25))):
        rng = np.random.default_rng(seed + k)
        U, V = np.arange(-14, 3, s), np.arange(-24, 24, s)
        c = np.array([(u, v) for u in U for v in V]) + rng.uniform(-.48, .48, (len(U) * len(V), 2)) * s
        d = np.linalg.norm((pts[:, None] - c[None]) * (1, rng.uniform(.7, 1.1)), axis=2)
        i = d.argmin(1)
        high += tall * (1 - (d[np.arange(len(pts)), i] / (s * .72)) ** 2) - tall * .5 + rng.uniform(-odd, odd, len(c))[i] + ((pts - c[i]) * rng.uniform(-.4, .4, (len(c), 2))[i]).sum(1)
    return high


def _rocks(M, S, fine) -> None:
    """The cliff at the palace's foot: blocks of travertine heaped highest under the god, down to the water's edge."""
    land = shapely.Polygon(SHORE)
    h = .27 if fine else .9
    U, V = np.arange(-13, .2, h), np.arange(-21.6, 21.6, h)
    G = np.array([(u, v) for u in U for v in V])
    v = np.abs(G[:, 1])
    edge = shapely.distance(shapely.points(G), land.exterior) * np.where(shapely.contains_xy(land, *G.T), 1, -1)
    high = np.interp(v, [0, 2.6, 4.5, 8, 12, 16, 21], [4.6, 4.5, 3.3, 2.9, 2.6, 2.2, .9])
    base = np.minimum(high, .55 + 1.75 * np.clip(edge, 0, 9) ** .62)
    H = np.where(edge > -.2, base + _boulders(G, 5) * np.clip(base * .45, .25, .95), -1.2)
    H = np.where(G[:, 0] < -5.2, np.minimum(H, np.interp(v, [2.5, 4, 8, 11], [1.9, 1.5, 1.8, 9])), H)  # and before the horses
    fall = np.interp(G[:, 0], [-11, -9.2, -7.3, -5.6, -4.4, -3], [.2, .7, 1.7, 2.9, 4.2, 5.0])
    H = np.where(v < 5.5, np.minimum(H, fall + np.clip(v - 2.8, 0, 9) * 1.1), H)  # room for the falls
    H = H.reshape(len(U), len(V))
    P = np.array([[(*(q := S.w(u, v))[:1], S.y + H[i, j], q[1]) for j, v in enumerate(V)] for i, u in enumerate(U)])
    for i in range(len(U) - 1):
        for j in range(len(V) - 1):
            q = [P[i, j], P[i, j + 1], P[i + 1, j + 1], P[i + 1, j]]
            if max(x[1] for x in q) - S.y > .4:
                quad(M, q[:3], (0, 1, 0), BRICKS)
                quad(M, [q[0], q[2], q[3]], (0, 1, 0), BRICKS)


def _pool(M, S, fine) -> None:
    """The wide basin with its rim of travertine and a step round it, and the three shells one under another that the water falls through."""
    p = [S.w(*q) for q in _ring([*POOL, (1, 19), (1, -18.6)])]
    M.level(p, S.y + .62, ACCENT)
    path = [S.w(*q) for q in _smooth(POOL)]
    o.moulding(M, path[::-1] if _side_of(path, S.w(-10, 0)) else path, [(.85, S.y - 1), (.85, S.y + .16), (.3, S.y + .17), (.3, S.y + .55), (.36, S.y + .6), (.42, S.y + .74), (.36, S.y + .92), (-.3, S.y + .95), (-.34, S.y + .45)], False, TRIM)
    n = 22 if fine else 8
    a0 = math.atan2(-S.e[1], -S.e[0]) - 1.75
    for u, r, y in ((-4.2, 2.0, 3.75), (-5.2, 2.9, 2.55), (-6.2, 3.9, 1.45)):
        c = S.w(u, .2)
        o.lathe(M, c, [(r * .72, S.y + y - .75), (r * .93, S.y + y - .3), (r, S.y + y - .05), (r * .99, S.y + y + .06), (r * .93, S.y + y + .06), (r * .9, S.y + y - .12)], n, TRIM, a0, 3.5, .5, lobes=18, depth=.05)
        o.lathe(M, c, [(r * .96, S.y + y), (0, S.y + y + .02)], n, ACCENT, a0, 3.5)
        with wearing(M, SHEET=(K.PLASTER, "#dcebe8", 0)):  # what runs over the edge, in ragged sheets
            low = {3.75: 2.6, 2.55: 1.5, 1.45: .63}[y]
            for i in range(int(n * .9)):
                t = a0 + 3.5 * (i + .5 + .25 * math.sin(i * 5.1)) / (n * .9)
                half = (.42 + .16 * math.sin(i * 2.7)) * 3.5 / n
                if i % 5 == 3:
                    continue
                Q = [(c[0] + R * math.cos(t + s * half), S.y + v, c[1] + R * math.sin(t + s * half))
                     for s, R, v in ((-1, r * 1.0, y + .07), (1, r * 1.0, y + .07), (1, r * 1.05, y - .25), (1, r * 1.10, low), (-1, r * 1.10, low), (-1, r * 1.05, y - .25))]
                for f in ([Q[0], Q[1], Q[2], Q[5]], [Q[5], Q[2], Q[3], Q[4]]):
                    quad(M, f, (math.cos(t), .2, math.sin(t)), SHEET)
        rough = [(r * k * math.cos(t), r * k * math.sin(t)) for t in a0 + np.arange(n + 1) * 3.5 / n for k in (1.06, 1.24 + .06 * math.sin(t * 9))]
        for i in range(n):  # and the foam where it lands
            q = [rough[2 * i], rough[2 * i + 1], rough[2 * i + 3], rough[2 * i + 2]]
            quad(M, [(c[0] + x, S.y + {3.75: 2.6, 2.55: 1.5, 1.45: .645}[y], c[1] + z) for x, z in q], (0, 1, 0), SHEET)


def _smooth(pts, n=3) -> list:
    """A line of points with its corners rounded off."""
    p = np.array(pts, float)
    for _ in range(1):
        q = [p[0]]
        for a, b in zip(p, p[1:]):
            q += [a * .75 + b * .25, a * .25 + b * .75]
        p = np.array([*q, p[-1]])
    return [tuple(v) for v in p]


def _side_of(path, spot) -> bool:
    """Does the spot lie on the outer side of this path?"""
    a, b = np.array(path[len(path) // 2]), np.array(path[len(path) // 2 + 1])
    return float(np.array(o.out((b - a) / np.hypot(*(b - a)))) @ (np.array(spot) - a)) > 0


def _sea(M, S, fine) -> None:
    """The god of the sea on his shell, and before him two horses with the tails of fish, each held by a man who blows a conch."""
    n = -np.array(S.e)
    d = np.array([-n[1], n[0]]) * -1
    size = "n" if fine else "t"
    with wearing(M, TRIM=(K.STONE, CARVING, 5.1), SHEET=(K.STONE, CARVING, 5.1)):
        c = np.array(S.w(-2.6, 0))
        o.lathe(M, c, [(.5, S.y + 4.2), (1.0, S.y + 4.5), (1.65, S.y + 4.95), (1.9, S.y + 5.35), (1.8, S.y + 5.4), (0, S.y + 5.25)], 26 if fine else 10, TRIM, crease=.6, lobes=13, depth=.14)
        for e in (-1, 1):  # scrolls at the shell's sides
            _tubes(M, [([(0, 0, -.3), (e * .5, .1, .3), (e * .95, .45, .55), (e * 1.0, .85, .35), (e * .7, .85, .15), (e * .72, .6, .25)], [.3, .32, .28, .2, .14, .06])], c + n * .3 + d * e * 1.1, S.y + 4.4, n, 1.0, TRIM, 8)
        _god(M, c + n * .1, S.y + 5.3, 5.9, n + d * .1)
        for e, rear in ((-1, .62), (1, .34)):
            f = n + d * e * .55
            h = np.array(S.w(-6.3, e * 5.1))
            _horse(M, h, S.y + 1.3, 5.0, f, rear, TRIM, True, -.5 * e, 14)
            g = np.array(S.w(-7.6, e * 7.5))
            _man(M, g, S.y + 1.5, 3.4, f - d * e * .7, e)


def _god(M, c, y, h, way) -> None:
    """The sea itself: a bearded man, bare to the hips, a heavy cloth round his legs and over one shoulder, who stills the waters with an outstretched hand."""
    _piece(M, "n1" if M.fine else "f1", c, y, h, way, lambda v, r: v < .56 or v > .85 and r < .11)  # (its head, and the folds about the legs)
    arm = [.046, .040, .040, .028, .026]
    _tubes(M, [([(0, .50, .0), (0, .57, .005), (0, .66, .012), (0, .75, .012), (0, .80, .0), (0, .835, .0)], [(.108, .085), (.092, .072), (.112, .080), (.130, .082), (.085, .060), (.040, .042)]),
               ([(0, .81, .0), (0, .85, .004), (0, .89, .008)], [(.044, .042), (.042, .042), (.036, .036)]),
               ([(.115, .775, .0), (.20, .70, .02), (.25, .63, .07), (.29, .60, .16), (.32, .60, .22)], arm), ([(-.115, .775, .0), (-.18, .67, -.03), (-.20, .58, .0), (-.15, .53, .08), (-.10, .53, .11)], arm),
               ([(-.10, .83, -.02), (-.16, .74, -.07), (-.17, .58, -.10), (-.20, .40, -.10), (-.26, .22, -.12), (-.24, .06, -.06)], [(.05, .03), (.055, .035), (.07, .04), (.08, .045), (.085, .05), (.06, .04)]),
               ([(.14, .50, .06), (.0, .52, .10), (-.13, .50, .06), (-.17, .48, -.04)], [(.035, .035), (.045, .04), (.045, .04), (.03, .03)])], c, y, way, h, TRIM, 16 if M.fine else 5)


def _man(M, c, y, h, way, e) -> None:
    """A strong man bare to the hips, one arm up, whose legs are the tails of fish."""
    _tubes(M, [([(0, .30, .02), (0, .38, .01), (0, .48, 0), (0, .60, .01), (0, .72, .0), (0, .80, .0)], [(.10, .08), (.125, .095), (.098, .074), (.112, .080), (.132, .080), (.06, .05)]),
               ([(0, .80, 0), (0, .85, .004), (0, .89, .008)], [(.05, .048), (.044, .044), (.036, .036)]), ([(e * .12, .75, 0), (e * .25, .80, .05), (e * .23, .97, .15)], [.045, .036, .026]),
               ([(-e * .12, .75, 0), (-e * .18, .68, .04), (-e * .22, .62, .10), (-e * .16, .70, .17), (-e * .08, .80, .18)], [.045, .040, .034, .028, .024]),
               ([(-e * .02, .895, .09), (-e * .04, .87, .16), (-e * .08, .84, .22), (-e * .12, .86, .30)], [.012, .026, .042, .052]),
               ([(.05, .40, .0), (.16, .28, .14), (.22, .16, .0), (.38, .12, -.16), (.42, .26, -.26)], [.085, .085, .06, .04, .02]),
               ([(-.05, .40, .0), (-.16, .28, .14), (-.24, .15, .02), (-.40, .10, -.10), (-.46, .22, -.2)], [.085, .085, .06, .04, .02])],
           c, y, way, h, TRIM, 14 if M.fine else 5)
    _piece(M, "n1" if M.fine else "f1", c, y, h, way, lambda v, r: v > .85 and r < .11)


def pools(which: str) -> list[dict]:
    """The water that lies and falls there, for a page that has moving water: outlines in (u, v) and heights over the ground."""
    return [dict(y=.64, line=[*POOL, (0, 19), (0, -18.6)])] if which == TREVI else []


# ------------------------------------------------------------------------------------------------ the Vittoriano

STAGE, KING, HALL, LOFT, ROOF = 6.0, 20.0, 25.0, 35.0, 60.0  # the altar's terrace, the rider's, the one under the colonnade, the colonnade's floor, its top
BEND = 220.0  # the colonnade is a shallow bow: it falls back by v * v / BEND
WING = 45.9  # from the middle to the middle of an end temple
SIDES = [(72, -57.5), (72, -36), (80, -36), (80, 36), (72, 36), (72, 57), (77.5, 57), (77.5, 64), (101.4, 64.5), (101.4, 69.7), (139.7, 70), (141.6, 69.6), (146, 49), (139.3, 48.6), (140.8, 43.3), (134.5, 42.6), (136.9, 2.7),
         (136.5, -2.3), (137.7, -15.3), (137.7, -38), (153.8, -36.6), (158.5, -36), (159.9, -63), (157.7, -63), (157.8, -73), (130.1, -73.2), (130.1, -75.9), (107, -75.7), (106.7, -63.2), (81.2, -63.6), (81.1, -57.5)]


def _altar(M, S, fine) -> None:
    _approach(M, S, fine)
    _hearth(M, S, fine)
    _flights(M, S, fine)
    _hall(M, S, fine)
    for e in (-1, 1):
        _temple(M, S, e, fine)


def _courses(M, S, p, q, y0, y1, z=0.0, step=1.0) -> None:
    """The joints of great blocks on a wall, as thin shadows."""
    W = Wall(M, S, p, q)
    if M.fine and W.L > 3:
        for y in np.arange(y0 + step, y1 - .3, step):
            with wearing(M, TRIM=(K.STONE, "#c9c5bb", 5.1)):
                W.flat(shapely.box(.2, y, W.L - .2, y + .035), z + .012, TRIM)


def _approach(M, S, fine) -> None:
    """The great stair from the square between two bronze groups, with a lion on either hand, up to the altar's terrace, and the four groups of marble on the blocks beside it."""
    w = 19.1
    lay = [(3.4, 7.2), (9.2, 13.0), (15.0, 18.8), (20.6, 22.9), (24.4, 26.9)]
    y, rise = 0.0, STAGE / 5
    _stairs(M, S, -12, 3.4, -w, w, -5, 0, .17, -6)  # (steps go on under the ground, for a square that lies lower than the palace does)
    for i, (a, b) in enumerate(lay):
        _stairs(M, S, a, b, -w, w, y, y + rise, .17, -3)
        y += rise
        _bar(M, S, b, lay[i + 1][0] if i < 4 else 28.2, -w, w, -3, y, BLANK, LEVEL)
    for e in (-1, 1):
        cheek = [(3, e * w), (3, e * (w + 1.5)), (28, e * (w + 1.5)), (28, e * w)]
        for i in range(5):
            a, b = 3 + 5 * i, 8 + 5 * i
            _bar(M, S, a, b + .02, *sorted((e * w, e * (w + 1.5))), -6, 1.2 + rise * (i + 1), BLANK, TRIM)
            _bar(M, S, a - .15, b + .15, *sorted((e * (w - .15), e * (w + 1.65))), 1.2 + rise * (i + 1), 1.5 + rise * (i + 1), TRIM)
        c = [(-2.7, e * 19.4), (-2.7, e * 23.8), (2.4, e * 23.8), (2.4, e * 19.4)]
        _block(M, S, c, -6, 5.4)
        _mould(M, S, c, 0, [(.5, -5), (.5, .8), (.3, 1.0), (.1, 1.3), (0, 1.4)])
        _crown(M, S, c, 5.9, .9, .6)
        _block(M, S, _out(c, -.7), 5.4, 6.6, TRIM, TRIM)
        with wearing(M, SHEET=(K.GOLD, "#a88c4c", 0)):
            _crowd(M, S.w(0, e * 21.6), S.y + 6.6, 5.2, -S.e, 5, SHEET, 1 + e)
        c = [(15.6, e * 17.2), (15.6, e * 18.9), (19.4, e * 18.9), (19.4, e * 17.2)]  # lions with wings
        _block(M, S, c, 1, 5.4, BLANK, TRIM)
        _crown(M, S, c, 5.5, .4, .25)
        with wearing(M, TRIM=M.wear[SHEET]):
            lion = S.w(17.5, e * 18.05)
            o.carved(M, "nl" if fine else "fl", lion, S.y + 5.5, tuple(-S.e), (3.9, 3.9, 3.9))
            _wings(M, lion, S.y + 5.0, 2.6, -S.e, SHEET, .35)
        # columns of victory at the head of the stair
        c = S.w(30.0, e * 18.6)
        _bar(M, S, 28.6, 31.4, *sorted((e * 17.2, e * 20.0)), STAGE - .5, STAGE + 2.2, BLANK, TRIM)
        _column(M, c, S.y + STAGE + 2.2, S.y + 14.4, .62, (0.0, 1.0))
        _victory(M, c, S.y + 14.4, 3.4, -S.e, SHEET, 1)
        # the block at the side, whose front stands behind a fountain
        v0, v1 = sorted((e * 36, e * 57.3))
        A = [(36.9, v0), (36.9, v1), (56, v1), (56, v0)]
        _block(M, S, A, -8, 8.6)
        _mould(M, S, A, 0, [(.6, -7), (.6, 1.4), (.35, 1.7), (0, 2.0)])
        _crown(M, S, A, 9.6, 1.6, .9)
        _block(M, S, _out(A, .02), 8.5, 9.55, BLANK)
        W = Wall(M, S, (36.9, v0), (36.9, v1))
        for x in (2.7, W.L - 2.7):
            W.box(x - 2.0, x + 2.0, 0, 8.0, 0, .45, BLANK)
            W.box(x - 1.5, x + 1.5, 3, 7.0, .45, .53, TRIM)
        n = shapely.union_all([shapely.box(W.L / 2 - 3.6, 0, W.L / 2 + 3.6, 3.2), shapely.Point(W.L / 2, 3.2).buffer(3.6, quad_segs=6)])
        W.plate(n.buffer(.7).intersection(shapely.box(0, 0, W.L, 8)).difference(n), .4, 0, TRIM)
        with wearing(M, TRIM=(K.STONE, "#e2ddd2", 5.1)):
            _crowd(M, W.P(W.L / 2, 0, .9)[::2], S.y + 1.8, 3.4, W.n, 3, TRIM, 2)  # a sea in stone over its basin
            W.box(W.L / 2 - 2.6, W.L / 2 + 2.6, 0, 1.8, 0, 1.9, TRIM)
        for v in (v0 + 1.9, v1 - 1.9):
            _bar(M, S, 37.3, 40.1, v - 1.5, v + 1.5, 9.5, 11.4, BLANK, TRIM)
            _crowd(M, S.w(38.7, v), S.y + 11.4, 5.4, -S.e, 5, TRIM, int(v))
        _rail(M, S, [(38, v) for v in (v0 + 4, v1 - 4)], 9.6, 1.15)
        # from its top a stair goes up at the outer side, and broad landings after it
        _stairs(M, S, 56, 65, v0, v1, 9.6, 15.0, .17, -8)
        _bar(M, S, 65, 72.02, v0, v1, -8, 15.0, BLANK, LEVEL)
        for v in (v0 + .44, v1 - .44):
            for i in range(3):
                _bar(M, S, 56 + 3 * i, 59.02 + 3 * i, v - .5, v + .5, 0, 9.6 + 1.8 * (i + 1) + 1.0, BLANK, TRIM)


def _hearth(M, S, fine) -> None:
    """The altar's terrace with its rounded corners, the wall of the altar itself with the city's goddess in her shrine, and over it the king on his horse."""
    edge = [(28.2, -19.1), (28.2, 19.1), (28.8, 23), (30.4, 27), (33.2, 31.2), (36.9, 34.6), (36.9, 36), (66, 36), (66, 17.3), (80, 17.3), (80, -17.3), (66, -17.3), (66, -36), (36.9, -36), (36.9, -34.6), (33.2, -31.2), (30.4, -27), (28.8, -23)]
    _block(M, S, edge, -8, STAGE)
    for e in (-1, 1):
        q = [(28.2, e * 19.1), (28.8, e * 23), (30.4, e * 27), (33.2, e * 31.2), (36.9, e * 34.6)][::e]
        _mould(M, S, q, 0, [(.5, -7), (.5, 1.2), (.25, 1.5), (0, 1.7)], False)
        _crown(M, S, q, STAGE, .8, .5, False)
        _rail(M, S, [tuple(v) for v in np.array(q) - o.mitre(np.array(q, float)) * .5], STAGE, 1.15)
    # the altar: a bowed wall with a relief all along it and a shrine in its middle
    bow = [(62, -17.3), (59.8, -15.6), (57.2, -11), (55.4, -7), (54.4, -3.4), (54.4, 3.4), (55.4, 7), (57.2, 11), (59.8, 15.6), (62, 17.3)]
    A = [*bow, (80, 17.3), (80, -17.3)]
    _block(M, S, A, STAGE - .5, KING)
    _mould(M, S, bow, STAGE, [(1.0, -.4), (1.0, .7), (.7, .8), (.7, 1.6), (.45, 1.9), (.2, 2.4), (0, 2.5)], False)
    for y, h, far in ((9.4, .5, .55), (14.8, .9, .8), (KING, .7, .6)):
        _crown(M, S, bow, y, h, far, False)
    for p, q in zip(bow, bow[1:]):
        W = Wall(M, S, p, q)
        _courses(M, S, p, q, 15.0, 19.2)
        if abs(p[1]) > 3.3 or abs(q[1]) > 3.5:
            W.flat(shapely.box(.1, 9.5, W.L - .1, 13.9), .02, BRICKS)
            for i in range(m := max(1, int(W.L / 1.25)) if fine else 0):  # people walk along it toward her
                x = W.L * (i + .5) / m
                side = W.d * (-1 if p[1] + q[1] > 0 else 1)
                o.carved(M, f"t{(i * 5 + int(abs(p[1]))) % 6}", W.P(x, 0, .14)[::2], S.y + 9.5, tuple(W.n + side * .8), (3.9 * (-1) ** i, 3.9, 3.2))
    W = Wall(M, S, (54.4, -3.4), (54.4, 3.4))
    with wearing(M, BLANK=(K.GOLD, "#b9963f", 0)):  # the field of gold behind her
        W.flat(shapely.box(1.5, 8.6, W.L - 1.5, 15.5), .04, BLANK)
    for x in (.9, W.L - .9):
        W.box(x - .55, x + .55, 7, 15.6, 0, 1.5, TRIM)
        W.box(x - .7, x + .7, 7, 8.0, 0, 1.75, TRIM)
        o.pilaster(M, W.P(0, 0, 1.5)[::2], W.d, x, .8, S.y + 8, S.y + 15.4, .15)
    W.box(.1, W.L - .1, 15.6, 17.0, 0, 1.8, TRIM)
    W.plate(shapely.Polygon([(-.1, 17.0), (W.L + .1, 17.0), (W.L / 2, 18.9)]), 1.9, 0, TRIM)
    W.box(1.5, W.L - 1.5, 6, 8.5, 0, 2.2, TRIM)
    W.box(0, W.L, 5.9, 7.0, 0, 3.4, TRIM)
    W.box(-1.2, W.L + 1.2, 5.9, 6.4, 0, 4.8, TRIM)
    saint(M, W.P(W.L / 2, 0, 1.0)[::2], S.y + 8.5, 5.9, W.n, 4, "n" if fine else "t")
    _rail(M, S, [tuple(v) for v in np.array(bow) - o.mitre(np.array(bow, float)) * .4], KING, 1.15)
    # the king: a plinth, an oval drum with the cities round it, and twelve metres of bronze
    c = 68.4
    B = [(61.4, -4.2), (61.4, 4.2), (75.6, 4.2), (75.6, -4.2)]
    _block(M, S, B, KING, 24.2, BLANK, TRIM)
    _mould(M, S, B, KING, [(.6, 0), (.6, .6), (.3, .9), (0, 1.0)])
    _crown(M, S, B, 24.9, .9, .6)
    _block(M, S, B, 24.1, 24.85, BLANK, TRIM)
    oval = lambda a, b, n=28 if fine else 10: [(c + a * math.copysign(abs(math.cos(t)) ** .72, math.cos(t)), b * math.copysign(abs(math.sin(t)) ** .72, math.sin(t))) for t in np.arange(n) * o.TAU / n]
    _block(M, S, oval(6.1, 3.2), 24.8, 31.4, BLANK, TRIM)
    _mould(M, S, oval(6.1, 3.2), 24.85, [(.6, 0), (.6, .5), (.2, .9), (0, 1.1)])
    _crown(M, S, oval(6.1, 3.2), 31.6, 1.1, .8)
    _block(M, S, oval(5.4, 2.4), 31.5, 33.6, BLANK, TRIM)
    _crown(M, S, oval(5.4, 2.4), 33.9, .8, .5)
    _block(M, S, oval(4.9, 1.9), 33.8, 34.6, TRIM, TRIM)
    for i in range(14 if fine else 0):
        t = (i + .5) * o.TAU / 14
        u, v = math.copysign(abs(math.cos(t)) ** .72, math.cos(t)), math.copysign(abs(math.sin(t)) ** .72, math.sin(t))
        way = np.array(S.w(u * 3, v * 6)) - np.array(S.w(0, 0))
        saint(M, S.w(c + 6.35 * u, 3.45 * v), S.y + 26.0, 4.3, way, i, "t")
    with wearing(M, TRIM=M.wear[SHEET]):
        o.carved(M, "nr" if fine else "fr", S.w(c + .4, 0), S.y + 34.55, tuple(-S.e), (24, 24, 24))


def _flights(M, S, fine) -> None:
    """The two broad stairs that go up round the king to the terrace before the colonnade."""
    for e in (-1, 1):
        v0, v1 = sorted((e * 17.35, e * 35.6))
        _stairs(M, S, 47.5, 62, v0, v1, STAGE, 14.5, .17)
        _bar(M, S, 62, 66, v0, v1, 0, 14.5, BLANK, LEVEL)
        _stairs(M, S, 66, 80.2, v0, v1, 14.5, HALL, .17, 0)
        for v in (e * 17.9, e * 35.8):
            for i in range(8):  # a parapet that goes up with them in steps
                a, y = 47.5 + 4.075 * i, STAGE + 1.25 + (HALL - STAGE) * (i + 1) / 8
                if abs(v) > 20 or a < 56:
                    _bar(M, S, a, a + 4.1, v - .4, v + .4, 5, y, BLANK, TRIM)
                    _bar(M, S, a - .1, a + 4.2, v - .52, v + .52, y, y + .22, TRIM)


def _hall(M, S, fine) -> None:
    """The great body of the building, and on it the curved hall: sixteen columns, a painted ceiling, a frieze, and an attic with sixteen figures."""
    _block(M, S, SIDES, -10, HALL)
    n = len(SIDES)
    for i, (p, q) in enumerate(zip(SIDES, SIDES[1:] + SIDES[:1])):
        L = math.dist(p, q)
        if i == 2 or L < 1.5:
            continue
        _courses(M, S, p, q, 4, 20.5, step=1.5)
        W = Wall(M, S, p, q)
        k = int(L / 7.5)
        for j in range(k):  # tall windows of the museum behind, between flat pillars
            x = L * (j + .5) / k
            if fine or j % 2 == 0:
                hole, frame = (shapely.union_all([shapely.box(x - a, y, x + a, 13), shapely.Point(x, 13).buffer(a, quad_segs=4)]) for a, y in ((1.1, 8), (1.5, 7.6)))
                W.flat(hole, .05, GLASS)
                W.plate(frame.difference(hole), .25, 0, TRIM)
            W.box(L * j / k + .1, L * j / k + 1.1, 3, 22, 0, .3, BLANK)
    _mould(M, S, SIDES, 0, [(.7, -9), (.7, 2.4), (.4, 2.8), (0, 3.2)])
    _crown(M, S, SIDES, HALL, 1.4, .9)
    _crown(M, S, SIDES, 4.2, .5, .35)
    _rail(M, S, [(80.4, -17.6), (80.4, 17.6)], HALL, 1.15)
    for e in (-1, 1):
        _rail(M, S, [(72.5, e * 36.6), (72.5, e * 56.8)][::e], HALL, 1.15)
    bow = lambda u, m, half=34.6: [(u - v * v / BEND, v) for v in np.linspace(-half, half, m)]
    m = 24 if fine else 8
    front, back = bow(116.0, m), bow(127.0, m)
    floor = [*front, *back[::-1]]
    _block(M, S, floor, HALL - .1, LOFT)
    _mould(M, S, front, HALL, [(1.1, 0), (1.1, .5), (.8, .5), (.8, 1.0), (.5, 1.0), (.5, 2.2), (.2, 2.5), (0, 2.7)], False)
    _crown(M, S, front, LOFT, .9, .7, False)
    for i, (p, q) in enumerate(zip(front, front[1:])):
        _courses(M, S, p, q, HALL + 2.6, LOFT - 1.0, step=.95)
    _block(M, S, [*bow(125.4, m), *bow(127.0, m)[::-1]], LOFT - .1, 52.4)
    for e in (-1, 1):  # it runs on until it meets the temples
        _bar(M, S, 120.05, 121.4, *sorted((e * 34.5, e * 36.8)), LOFT - .1, 51.35, BLANK, TRIM)
    wall = bow(125.4, m)
    for p, q in zip(wall, wall[1:]):
        W = Wall(M, S, p, q)
        with wearing(M, TRIM=(K.PLASTER, "#8a6a33", 0)):  # mosaics on gold run along under the ceiling
            W.flat(shapely.box(0, 47.6, W.L, 50.6), .03, TRIM)
            if fine:
                with wearing(M, TRIM=(K.PLASTER, "#6d4a35", 0)):
                    W.flat(shapely.Point(W.L / 2, 49.1).buffer(1.05, quad_segs=4), .05, TRIM)
        W.box(0, W.L, 47.2, 47.6, 0, .25, TRIM)
        W.box(0, W.L, 50.6, 51.0, 0, .3, TRIM)
        W.box(0, W.L, LOFT, LOFT + 2.2, 0, .3, TRIM)
        if fine:
            W.box(-.45, .45, LOFT + 2.2, 47.2, 0, .18, TRIM)
            W.flat(shapely.box(.9, LOFT + 3, W.L - .9, 46.2).difference(shapely.box(1.1, LOFT + 3.2, W.L - 1.1, 46)), .03, BRICKS)
    V = [(i - 7.5) * 4.2 for i in range(16)]
    r = .86
    for v in V:
        u = 117.8 - v * v / BEND
        _column(M, S.w(u, v), S.y + LOFT, S.y + 51.3, r, (float(-S.e[1]), float(S.e[0])))
    # the beam, its painted underside, and the attic over it
    lip = bow(116.7, m)
    with wearing(M, LEVEL=(K.PLASTER, "#8f6a3a", 0)):
        M.level([S.w(*q) for q in [*lip, *bow(125.5, m)[::-1]]], S.y + 51.9, LEVEL, up=False)
        if fine:
            for v in V[:-1]:
                v += 2.1
                for a in (120.0, 122.2, 124.4):
                    u = a - v * v / BEND
                    with wearing(M, TIMBER=(K.PLASTER, "#5a3d22", 0)):
                        M.level([S.w(*q) for q in ((u - .9, v - 1.6), (u - .9, v + 1.6), (u + .9, v + 1.6), (u + .9, v - 1.6))], S.y + 51.87, TIMBER, up=False)
    _block(M, S, [*lip, *bow(119.0, m)[::-1]], 51.3, 52.0, TRIM, TRIM)
    M.level([S.w(*q) for q in [*lip, *bow(119.0, m)[::-1]]], S.y + 51.28, TRIM, up=False)
    _block(M, S, [*lip, *back[::-1]], 51.9, 59.4, BLANK, LEVEL)
    path = [S.w(*q) for q in lip]
    o.entablature(M, path, S.y + 51.3, 3.7, .06, dentils=fine, fine=fine)
    _crown(M, S, lip, 59.8, .9, .8, False)
    _mould(M, S, lip, 55.0, [(.35, 0), (.35, .5), (.15, .7), (0, .75)], False)
    for i in range(33):
        v = (i - 16) * 2.1
        u = 116.7 - v * v / BEND
        slope = 2 * v / BEND
        n = -S.e - np.array([-S.e[1], S.e[0]]) * slope
        c = np.array(S.w(u, v))
        d = np.array([-n[1], n[0]]) / np.hypot(*n) * -1
        if i % 2 == 0 and i > 0 and i < 32 or i in (0, 32):
            with wearing(M, TRIM=(K.STONE, "#f4f1eb", 5.1)):
                M.box(c + n * .25, d, (.62, .28), S.y + 55.0, S.y + 56.0, TRIM)
                saint(M, c + n * .3, S.y + 56.0, 3.1, n, i // 2, "f" if fine else "t")
        elif fine:  # a round shield between two of them
            for rr, z in ((.95, .10), (.72, .2)):
                P = np.array([[(*(c + n * k + d * rr * math.cos(t)), S.y + 57.3 + rr * math.sin(t)) for t in np.arange(15) * o.TAU / 14] for k in (0, z)])[..., [0, 2, 1]]
                for a, b in zip(range(14), range(1, 15)):
                    quad(M, [P[0, a], P[0, b], P[1, b], P[1, a]], P[1, a] - P[1, (a + 7) % 14], TRIM)
                quad(M, list(P[1, :-1]), (n[0], 0, n[1]), TRIM)
    _crest(M, S, lip, 59.8, fine)
    back_ = bow(127.0, m)[::-1]
    for p, q in zip(back_, back_[1:]):
        W = Wall(M, S, p, q)
        W.box(0, .9, HALL, 58, 0, .3, TRIM)
    _crown(M, S, back_, 59.8, .9, .8, False)
    _crown(M, S, back_, 52.4, .8, .5, False)


def _crest(M, S, path, y, fine, step=2.1) -> None:
    """A row of palm leaves cut in marble along the edge of a roof."""
    p = np.array(path, float)
    L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    for i in range(int(L[-1] / step) + 1 if fine else 0):
        s = min(i * step, L[-1] - .01)
        k = min(int(np.searchsorted(L, s, "right")) - 1, len(p) - 2)
        t = (p[k + 1] - p[k]) / (L[k + 1] - L[k])
        W = Wall(M, S, p[k], p[k + 1])
        x = s - L[k]
        big = 1.0 if i % 2 else .7
        g = shapely.Polygon([(x + a * big, y + b * big) for a, b in ((-.35, 0), (.35, 0), (.62, .45), (.40, .72), (.28, .95), (0, 1.35), (-.28, .95), (-.40, .72), (-.62, .45))])
        W.plate(g, .3, 0, TRIM)
        back = Wall(M, S, p[k + 1], p[k])
        back.flat(shapely.affinity.scale(shapely.affinity.translate(g, back.L - 2 * x, 0), -1, 1, origin=(back.L - x, 0)), 0, TRIM)


def _temple(M, S, e, fine) -> None:
    """One of the two temples at the ends: a deep porch of four columns up its own stair, half columns down its outer side and behind, and on a stepped roof a chariot of four."""
    v = e * WING
    a, b, u0, u1 = v - 11.5, v + 11.5, 106.0, 128.8
    body = [(u0, a), (u0, b), (u1, b), (u1, a)]
    _block(M, S, body, HALL - .1, LOFT)
    core = [(u0 + .4, a + 2.2), (u0 + .4, b - 2.2), (u1 - 2.2, b - 2.2), (u1 - 2.2, a + 2.2)]
    porch = [(97.8, v - 9), (97.8, v + 9), (u0 + .1, v + 9), (u0 + .1, v - 9)]
    _block(M, S, porch, HALL - .1, LOFT)
    for q, far in ((body, 1.0), (porch, .6)):
        _mould(M, S, q, HALL, [(far, 0), (far, 1.2), (far * .6, 1.5), (0, 2.2)])
        _crown(M, S, q, LOFT, .9, .6)
    _block(M, S, core, LOFT - .1, 51.6)
    # its own stair, between cheeks that carry two tall columns with victories
    _stairs(M, S, 81.8, 97.8, v - 7.2, v + 7.2, HALL, LOFT, .17, HALL - .1)
    for s in (-1, 1):
        for i in range(4):
            x, y = 81.8 + 4 * i, HALL + 1.0 + 2.5 * (i + 1)
            _bar(M, S, x, x + 4.02, *sorted((v + s * 7.2, v + s * 9)), HALL - .1, y, BLANK, TRIM)
            _bar(M, S, x - .12, x + 4.1, *sorted((v + s * 7.08, v + s * 9.12)), y, y + .25, TRIM)
        c = [(86.2, v + s * 7.1), (86.2, v + s * 9.9), (89.2, v + s * 9.9), (89.2, v + s * 7.1)]
        _block(M, S, c, HALL - .1, 32.5, BLANK, TRIM)
        _crown(M, S, c, 32.7, .5, .3)
        p = S.w(87.7, v + s * 8.5)
        _column(M, p, S.y + 32.7, S.y + 46.2, .72, (0.0, 1.0))
        M.box(p, (1.0, 0.0), (.7, .7), S.y + 46.2, S.y + 47.0, TRIM)
        _victory(M, p, S.y + 47.0, 4.2, -S.e, SHEET, 1)
        for i in range(2):  # the piers at the porch's corners
            x = (98.9, u0 - .4)[i]
            _bar(M, S, x - .85, x + .85, *sorted((v + s * 7.1, v + s * 8.8)), LOFT, 51.4, BLANK, TRIM)
            _bar(M, S, x - 1.0, x + 1.0, *sorted((v + s * 6.95, v + s * 8.95)), LOFT, LOFT + 1.1, TRIM)
            _bar(M, S, x - 1.0, x + 1.0, *sorted((v + s * 6.95, v + s * 8.95)), 50.0, 51.35, TRIM)
    d = (float(-S.e[1]), float(S.e[0]))
    for x in (-4.6, -1.55, 1.55, 4.6):
        _column(M, S.w(98.9, v + x), S.y + LOFT, S.y + 51.3, .80, d)
    for i in range(4):
        _column(M, S.w(108.4 + 4.5 * i, v + e * 10.3), S.y + LOFT, S.y + 51.3, .80, d)
    for i in range(3):
        _column(M, S.w(127.5, v + e * (4.6 - 5.2 * i)), S.y + LOFT, S.y + 51.3, .80, d)
    for x, y in ((u0 + .9, b - .9 if e > 0 else a + .9), (u1 - .9, b - .9 if e > 0 else a + .9), (u1 - .9, a + .9 if e > 0 else b - .9), (u0 + .9, a + .9 if e > 0 else b - .9)):
        _bar(M, S, x - .85, x + .85, y - .85, y + .85, LOFT, 51.4, BLANK, TRIM)
        _bar(M, S, x - 1.0, x + 1.0, y - 1.0, y + 1.0, LOFT, LOFT + 1.1, TRIM)
        _bar(M, S, x - 1.0, x + 1.0, y - 1.0, y + 1.0, 50.0, 51.35, TRIM)
    W = Wall(M, S, (u0 + .4, v - 6), (u0 + .4, v + 6))  # the great door in the dark of the porch
    W.flat(shapely.box(3.6, LOFT, 8.4, 46.5), .06, IRON)
    W.plate(shapely.box(2.9, LOFT, 9.1, 47.3).difference(shapely.box(3.6, LOFT, 8.4, 46.5)), .4, 0, TRIM)
    # what they carry
    P2 = [(97.9, v - 8.9), (97.9, v + 8.9), (u0, v + 8.9), (u0, v - 8.9)]
    _block(M, S, body, 51.3, 61.2, BLANK, TRIM)
    M.level([S.w(*q) for q in body], S.y + 51.3, TRIM, up=False)
    _block(M, S, P2, 51.3, 54.9, BLANK, TRIM)
    with wearing(M, LEVEL=(K.PLASTER, "#8f6a3a", 0)):
        M.level([S.w(*q) for q in P2], S.y + 51.31, LEVEL, up=False)
    ring = _ring([(97.9, v - 8.9), (97.9, v + 8.9), (u0, v + 8.9), (u0, b), (u1, b), (u1, a), (u0, a), (u0, v - 8.9)])
    o.entablature(M, [S.w(*q) for q in _short(ring)], S.y + 51.3, 3.7, .05, True, dentils=fine, fine=fine)
    p, q = S.w(97.9, v - 8.9), S.w(97.9, v + 8.9)
    o.pediment(M, p, q, S.y + 55.0, 4.3, .05, .7, TRIM)
    P = lambda u, x, y: (*(k := S.w(u, v + x))[:1], S.y + y, k[1])
    for s in (-1, 1):
        quad(M, [P(97.9, s * 10.2, 54.95), P(97.9, 0, 59.95), P(u0 + .05, 0, 59.95), P(u0 + .05, s * 10.2, 54.95)], (0, 1, 0), PITCHED)
    W = Wall(M, S, (97.9, v - 8.9), (97.9, v + 8.9))
    for x, h in ((0, 3.0), (-1.7, 2.6), (1.7, 2.6), (-3.3, 1.9), (3.3, 1.9), (-4.7, 1.3), (4.7, 1.3)) if fine else ():
        o.carved(M, f"t{int(abs(x * 3)) % 6}", W.P(8.9 + x, 0, .25)[::2], S.y + 55.3, tuple(W.n + W.d * x * .1), (h, h, h * .8))
    _crown(M, S, body, 61.4, 1.0, .8)
    _mould(M, S, body, 55.0, [(.3, 0), (.3, .5), (0, .75)])
    out = Wall(M, S, *(((u1, a), (u0, a)) if e < 0 else ((u0, b), (u1, b))))
    for i in range(5 if fine else 0):
        x = out.L * (i + .5) / 5
        out.plate(shapely.box(x - 1.5, 56.4, x + 1.5, 60).difference(shapely.box(x - 1.2, 56.7, x + 1.2, 59.7)), .15, 0, TRIM)
        saint(M, out.P(x, 0, .3)[::2], S.y + 56.7, 2.9, out.n, i, "t")
    _crest(M, S, body + body[:1], 61.4, fine, 2.4)
    c, half = (u0 + u1) / 2, 9.6
    for i, y in enumerate((61.2, 63.4, 65.6, 67.8)):
        h = half - 1.55 * i
        A = [(c - h, v - h), (c - h, v + h), (c + h, v + h), (c + h, v - h)]
        _block(M, S, A, y, y + 2.2, BLANK, TRIM)
        _crown(M, S, A, y + 2.25, .5, .3)
    _quadriga(M, S.w(c - .8, v), S.y + 70.0, 11.0, -S.e)


# ------------------------------------------------------------------------------------------------ Castel Sant'Angelo

HEART = 44.25, 0.0  # the middle of the drum
YARD = [(0, -43.6), (0, 42.6), (88.7, 42.2), (88.7, -44.6)]  # the square of walls round it
WALK_ = 12.2  # how high one walks on them
CORNERS = [  # the four bastions, and how high each is
    ([(-6.2, -34.0), (-9.7, -35.3), (-11.2, -39.2), (-12.7, -42.9), (-11.5, -46.9), (-8.2, -53.1), (-3.7, -56.3), (2.3, -58.2), (9.8, -55.4), (11.7, -49.0), (13.2, -43.9), (6, -36), (0, -31.9)], 13.8),
    ([(0, 31.6), (-3.9, 32.8), (-9.7, 34.6), (-11.2, 40.9), (-10.1, 48.3), (-4.1, 53.1), (4.2, 53.3), (9.9, 50.0), (12.1, 43.1), (6, 36)], 10.0),
    ([(74.1, 42.5), (76.7, 58.0), (81.9, 60.3), (86.4, 62.4), (92.9, 61.9), (98.6, 61.4), (106.8, 53.4), (110.1, 41.8), (104.8, 31.9), (99.1, 30.6), (88.7, 28.1), (82, 36)], 15.0),
    ([(88.6, -30.6), (95.1, -32.7), (103.1, -35.3), (106.8, -45.4), (104.5, -56.7), (98.4, -63.2), (87.3, -63.6), (76.9, -58.8), (72.9, -45.1), (82, -37)], 15.0)]


def _round(r, n, a0=0.0, a1=o.TAU, c=HEART) -> list:
    t = a0 + (a1 - a0) * np.arange(n + (a1 - a0 < 6.28)) / n
    return [(c[0] - r * math.cos(a), c[1] + r * math.sin(a)) for a in t]  # (from the front, toward the right hand)


def _castle(M, S, fine) -> None:
    _walls(M, S, fine)
    for q, high in CORNERS:
        _bastion(M, S, q, high, fine)
    _drum(M, S, fine)
    _papal(M, S, fine)


def _walls(M, S, fine) -> None:
    """The square of brick walls: patched with plaster low down, windows of the guards' houses behind, and a covered walk thrown out over arches with teeth on it."""
    n = 4
    for i in range(n):
        p, q = YARD[i], YARD[(i + 1) % n]
        W = Wall(M, S, p, q)
        L = W.L
        a, b = {0: (11.5, L - 11), 1: (12, L - 15), 2: (13, L - 14), 3: (15, L - 13.4)}[i]
        gate = i == 0
        x0 = L / 2 + .8
        holes = [(x - .7, x + .7, 6.6, 8.4) for x in np.arange(a + 6, b - 4, 7.5) if not gate or abs(x - x0) > 6] if fine else []
        if gate:
            _pierce(W, 0, L, -2, WALK_, [(x0 - 1.7, x0 + 1.7, 0, 4.6), *holes], 0, -.8)
        else:
            _pierce(W, 0, L, -3, WALK_, holes, 0, -.6)
        for x, _, lo, hi in ((.5 * (h[0] + h[1]), 0, *h[2:]) for h in holes):
            _hole(W, x, 1.4, lo, hi, .55, bars=False, frame=.18)
            for k in range(4):
                W.box(x - .52 + .35 * k - .025, x - .52 + .35 * k + .025, lo, hi, -.2, -.15, IRON)
        rng = np.random.default_rng(7 + i)
        for _ in range(int(L / 5)):  # what is left of its plaster, gray and pink
            with wearing(M, BLANK=(K.PLASTER, ("#b39c82", "#a48d77", "#bd9b7c", "#ab9f8e")[_ % 4], 0)):
                x, w, y, h = rng.uniform(a, b - 6), rng.uniform(4, 11), rng.uniform(.4, 2), rng.uniform(2.4, 4.4)
                t = np.arange(9) * o.TAU / 9 + .2
                g = shapely.Polygon([(x + w / 2 + w / 2 * math.cos(k) * rng.uniform(.8, 1.1), y + h / 2 + h / 2 * math.sin(k) * rng.uniform(.75, 1.1)) for k in t])
                g = g.intersection(shapely.box(a, .3, b, 6.2)).difference(shapely.box(x0 - 5, 0, x0 + 5, 9) if gate else shapely.Point(0, -50))
                W.flat(g, .02 + .006 * _, BLANK)
        W.box(0, L, -3, .5, 0, .5, BLANK, top=.4)
        W.ledge(5.7, .32, .22)
        _corbels(M, S, [p, q], WALK_ - 1.9, 1.9, .75, 1.55, False)
        out = 0.75
        U = Wall(M, S, *(np.array(v) - S_n * out for v, S_n in ((p, _in(p, q)), (q, _in(p, q)))))
        U.box(0, L, WALK_, WALK_ + .22, 0, .1, TRIM)
        _merlons(M, S, [np.array(p) - _in(p, q) * out, np.array(q) - _in(p, q) * out], WALK_ + .2, 2.4, 1.75, .6, False)
        d = np.array(q, float) - p
        inner = [p, q, tuple(np.array(q) + _in(p, q) * 4.2), tuple(np.array(p) + _in(p, q) * 4.2)]
        _block(M, S, [tuple(np.array(v) - _in(p, q) * out) for v in (p, q)] + inner[2:], WALK_ - .02, WALK_ + .1, BLANK, LEVEL)
        B = Wall(M, S, inner[2], inner[3])
        B.flat(shapely.box(4, -1, B.L - 4, WALK_), 0, BLANK)
        if gate:  # the way in: an arch of travertine between flat columns, a tablet over it
            W.flat(shapely.box(x0 - 1.7, 0, x0 + 1.7, 4.6), -.78, IRON)
            g = shapely.union_all([shapely.box(x0 - 1.7, 0, x0 + 1.7, 3.0), shapely.Point(x0, 3.0).buffer(1.6, quad_segs=6)])
            W.plate(shapely.box(x0 - 4.3, 0, x0 + 4.3, 5.4).difference(g), .5, -.3, TRIM)
            for s in (-1, 1):
                W.box(x0 + s * 3.4 - .5, x0 + s * 3.4 + .5, 0, 5.4, .5, .85, TRIM)
                W.box(x0 + s * 3.4 - .65, x0 + s * 3.4 + .65, 0, .8, .5, 1.0, TRIM)
            W.box(x0 - 4.6, x0 + 4.6, 5.4, 6.3, 0, 1.1, TRIM)
            W.box(x0 - 1.7, x0 + 1.7, 6.5, 9.2, 0, .35, TRIM)
            W.plate(shapely.Polygon([(x0 - 2.1, 9.2), (x0 + 2.1, 9.2), (x0, 10.3)]), .55, 0, TRIM)
            for s in (-1, 1):  # the guards' low houses at both sides, under tiles
                _bar(M, S, -4.6, -.0, *sorted((s * 6.6 + .4, s * 17 + .4)), -1, 4.4, ACCENT, LEVEL)
                a_, b_ = sorted((s * 6.2 + .4, s * 17.4 + .4))
                P = lambda u, v, y: (*(k := S.w(u, v))[:1], S.y + y, k[1])
                quad(M, [P(-5.0, a_, 4.4), P(-5.0, b_, 4.4), P(-.05, b_, 5.6), P(-.05, a_, 5.6)], (0, 1, 0), PITCHED)
                quad(M, [P(-5.0, a_, 4.38), P(-5.0, b_, 4.38), P(-.05, b_, 5.58), P(-.05, a_, 5.58)], (0, -1, 0), TIMBER)
                for v in (a_ + .4, b_ - .4):
                    quad(M, [P(-4.6, v, 4.3), P(-.05, v, 4.3), P(-.05, v, 5.58)], np.subtract(S.w(0, v), S.w(0, v - (1 if v == b_ - .4 else -1))) @ np.array([[1, 0, 0], [0, 0, 1]]), ACCENT)
                V = Wall(M, S, (-4.6, a_ + .4), (-4.6, b_ - .4))
                for x in np.arange(1.6, V.L - 1, 2.6):
                    V.flat(shapely.box(x - .45, 1.4, x + .45, 3.0), .03, GLASS)
                    V.plate(shapely.box(x - .62, 1.2, x + .62, 3.2).difference(shapely.box(x - .45, 1.4, x + .45, 3.0)), .1, 0, TRIM)


def _in(p, q):
    """The way into the castle from the wall p to q."""
    d = np.array(q, float) - np.array(p, float)
    return np.array([d[1], -d[0]]) / np.hypot(*d)


def _bastion(M, S, pts, high, fine) -> None:
    """A many-sided bastion: a foot that leans, a roll of travertine round it, brackets and arches, and a parapet with holes for guns. The one toward the river downstream carries a round tower."""
    q = _ring(pts)
    A, B = _out(q, .9), _out(q, .05)
    for i in range(len(q)):
        j = (i + 1) % len(q)
        P = lambda v, y: (*(k := S.w(*v))[:1], S.y + y, k[1])
        W = Wall(M, S, q[i], q[j])
        quad(M, [P(A[i], -2), P(A[j], -2), P(B[j], high * .48), P(B[i], high * .48)], W.face, BLANK)
        W.flat(shapely.box(0, high * .48, W.L, high), 0, BLANK)
    _mould(M, S, q, high * .48, [(.05, -.05), (.32, 0), (.42, .18), (.32, .36), (0, .42)])
    top = _corbels(M, S, q, high - 2.2, 2.2, .85, 1.45)
    _mould(M, S, top, high, [(0, 0), (.14, .05), (.14, .25), (0, .3)])
    for a, b in zip(top, top[1:] + top[:1]):
        W = Wall(M, S, a, b)
        if W.L < 1.5:
            W.flat(shapely.box(0, high, W.L, high + 2.6), 0, BLANK)
            continue
        n = max(1, round(W.L / 3.6))
        H = [(W.L * (k + .5) / n - .55, W.L * (k + .5) / n + .55, high + .75, high + 1.65) for k in range(n)]
        _pierce(W, 0, W.L, high, high + 2.6, H, 0, -.8)
        for h in H:
            W.flat(shapely.box(*h[:1], h[2], h[1], h[3]), -.78, IRON)
    _mould(M, S, top, high + 2.6, [(0, 0), (.16, 0), (.16, .2), (-1.0, .28)], kind=TRIM)
    _block(M, S, _out(top, -.95), high - .5, high + 2.86, BLANK, LEVEL)
    if high < 12:
        c = (.5, 44.0)
        n = 24 if fine else 10
        ring = _round(4.7, n, c=c)
        o.lathe(M, S.w(*c), [(5.1, S.y + high), (4.7, S.y + high + 2.5), (4.7, S.y + 21.3)], n, BLANK, crease=.7)
        up = _corbels(M, S, ring, 19.4, 1.9, .7, 1.25)
        _mould(M, S, up, 21.3, [(0, 0), (.12, .04), (.12, .2), (0, .24)])
        _block(M, S, up, 21.2, 21.5, BLANK, LEVEL)
        _merlons(M, S, up, 21.4, 2.8, 2.0, .6)
        for k in range(8 if fine else 0):
            a = o.TAU * (k + .5) / 8
            W = Wall(M, S, *(tuple(np.array(c) + (-4.72 * math.cos(t), 4.72 * math.sin(t))) for t in (a - .06, a + .06)))
            W.flat(shapely.box(W.L / 2 - .12, 15.4, W.L / 2 + .12, 17.4), .03, IRON)


def _drum(M, S, fine) -> None:
    """The emperor's tomb, stripped of its marble to the rough stone, and over it the popes' brick: a smooth belt, brackets and arches all round, and a gallery with openings."""
    c, n = S.w(*HEART), 80 if fine else 30
    o.lathe(M, c, [(34.6, S.y - 1), (34.6, S.y + 4.4), (33.9, S.y + 4.7), (32.0, S.y + 4.8)], n, BLANK, crease=.4)
    o.lathe(M, c, [(34.7, S.y + 4.2), (34.9, S.y + 4.3), (34.9, S.y + 4.7), (33.8, S.y + 4.86)], n, TRIM, crease=.4)
    # the core, eaten by a thousand years of rain and of people who wanted its stone: bulges and hollows, in courses
    m, k = (240, 26) if fine else (40, 4)
    rng = np.random.default_rng(3)
    y = np.linspace(4.7, 17.6, k)
    t = np.arange(m + 1) * o.TAU / m
    big = sum(rng.uniform(.03, .09) * np.sin(t * f + rng.uniform(0, 6)) for f in (5, 9, 14, 23, 31))
    fine_ = rng.uniform(-.16, .10, (k, m + 1)) if fine else np.zeros((k, m + 1))
    fine_[:, -1] = fine_[:, 0]
    course = np.array([rng.uniform(-.10, .10) for _ in y])
    R = 31.6 + (17.6 - y[:, None]) * .035 + big[None] + fine_ + course[:, None]
    R[-1] = 31.55
    P = np.stack([c[0] + R * np.cos(t), S.y + np.broadcast_to(y[:, None], R.shape), c[1] + R * np.sin(t)], -1)
    N = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))
    N[:, 0] = N[:, -1] = (N[:, 0] + N[:, -1]) / 2
    N /= np.linalg.norm(N, axis=2, keepdims=True)
    N *= np.sign((N * np.stack([np.cos(t), 0 * t, np.sin(t)], -1)[None]).sum(-1, keepdims=True))
    x = np.cross(P[1, 0] - P[0, 0], P[1, 1] - P[0, 0])
    uv = np.stack(np.broadcast_arrays((t * 31.6)[None], y[:, None]), -1).astype(float)
    o.sheet(M, *((P, N, BRICKS, uv) if x @ N[0, 0] > 0 else (P[:, ::-1], N[:, ::-1], BRICKS, uv[:, ::-1])))
    for i in range(40 if fine else 0):  # blocks of the old casing that nobody could pull out
        a, yy = rng.uniform(0, o.TAU), rng.uniform(5, 16)
        d = (math.sin(a), -math.cos(a))
        q = (c[0] + 31.9 * math.cos(a), c[1] + 31.9 * math.sin(a))
        with wearing(M, TRIM=(K.STONE, "#a2977f", 5.1)):
            M.box(q, d, (rng.uniform(.5, 1.0), .5), S.y + yy, S.y + yy + rng.uniform(.5, .8), TRIM, under=True)
    o.lathe(M, c, [(31.55, S.y + 17.5), (31.85, S.y + 17.7), (31.85, S.y + 18.0), (31.5, S.y + 18.2), (31.5, S.y + 25.1)], n, BLANK, crease=.4)
    for lo in (20.4,):
        o.lathe(M, c, [(31.5, S.y + lo), (31.68, S.y + lo + .05), (31.68, S.y + lo + .25), (31.5, S.y + lo + .3)], n, TRIM, crease=.4)
    ring = _round(31.5, 100 if fine else 30)
    up = _corbels(M, S, ring, 22.4, 2.7, 1.5, 2.0)
    r = 33.0
    _mould(M, S, up, 25.1, [(0, 0), (.16, .05), (.16, .3), (0, .36)])
    k = 25 if fine else 15
    each = len(up) // k
    for i in range(k):  # the gallery: four flats of the ring to a bay, with an opening in the middle two
        p = [up[(each * i + j) % len(up)] for j in range(each + 1)]
        for j, (a, b) in enumerate(zip(p, p[1:])):
            W = Wall(M, S, a, b)
            if fine and j in (1, 2):
                _pierce(W, 0, W.L, 25.4, 30.4, [(.35 if j == 1 else 0, W.L - (.35 if j == 2 else 0), 27.0, 29.0)], 0, -.9)
                W.flat(shapely.box(0, 27.0, W.L, 29.0), -.88, IRON)
                W.box(0, W.L, 26.75, 27.0, 0, .14, TRIM)
                W.box(0, W.L, 29.0, 29.2, 0, .1, TRIM)
            else:
                W.flat(shapely.box(0, 25.4, W.L, 30.4), 0, BLANK)
    _mould(M, S, up, 30.4, [(0, 0), (.15, .05), (.4, .3), (.4, .55), (.06, .6), (.06, 1.5), (.2, 1.52), (.2, 1.75), (-.6, 1.8), (-.6, .2)])
    # within: a walk, a ring of houses under tiles, their inner walls
    _annulus(M, S, r - 3.3, r - .5, 30.62, 30.62, n, LEVEL)
    wide = r - 3.2
    _ringwall(M, S, wide, 30.6, 31.8, n, 1, BLANK)
    _annulus(M, S, wide - 4.0, wide + .35, 33.6, 31.7, n, PITCHED)
    _annulus(M, S, wide - 9.5, wide - 4.0, 31.4, 33.6, n, PITCHED)
    _ringwall(M, S, wide - 9.4, 24.0, 31.45, n, -1, ACCENT)
    M.level([S.w(*q) for q in _round(wide - 9, n)], S.y + 24.0, LEVEL)


def _annulus(M, S, r0, r1, y0, y1, n, kind) -> None:
    """A flat or leaning ring round the middle: y0 at its inner edge, y1 at its outer one."""
    a, b = _round(r0, n), _round(r1, n)
    P = lambda q, y: (*(k := S.w(*q))[:1], S.y + y, k[1])
    for i in range(n):
        j = (i + 1) % n
        quad(M, [P(a[i], y0), P(b[i], y1), P(b[j], y1), P(a[j], y0)], (0, 1, 0), kind)


def _ringwall(M, S, r, y0, y1, n, way, kind) -> None:
    q = _round(r, n)
    c = np.array(S.w(*HEART))
    for a, b in zip(q, q[1:] + q[:1]):
        A, B = S.w(*a), S.w(*b)
        m = (np.array(A) + B) / 2 - c
        quad(M, [(A[0], S.y + y0, A[1]), (B[0], S.y + y0, B[1]), (B[0], S.y + y1, B[1]), (A[0], S.y + y1, A[1])], (m[0] * way, 0, m[1] * way), kind)


def _papal(M, S, fine) -> None:
    """The popes' rooms that stand up out of the drum, the open gallery on the river side, the square tower, and the bronze angel who puts up his sword."""
    v0, v1 = -8.2, 9.0
    front = 12.0
    # the front block, its loggia of three bays between granite columns over the drum's edge
    W = Wall(M, S, (front, v0), (front, v1))
    L, m = W.L, W.L / 2
    lo = [(m - 4.3, m + 4.3, 30.9, 34.3)]
    small = [(x - .55, x + .55, 35.6, 37.0) for x in (m - 6.4, m - 3.4, m + 3.4, m + 6.4)] + [(x - .5, x + .5, 31.6, 33.3) for x in (m - 6.7, m + 6.7)]
    _pierce(W, 0, L, 30.4, 38.4, [*lo, *small], 0, -.5)
    for a, b, p, q in small:
        W.flat(shapely.box(a, p, b, q), -.48, GLASS)
        W.plate(shapely.box(a - .2, p - .2, b + .2, q + .2).difference(shapely.box(a, p, b, q)), .1, 0, TRIM)
    a, b = v0 + m - 4.3, v0 + m + 4.3
    _bar(M, S, front + .4, front + 3.2, a, b, 30.0, 30.9, BLANK, LEVEL)
    with wearing(M, BLANK=(K.PLASTER, "#d9c7a6", 0)):
        for p, q in (((front + .1, a), (front + 3.2, a)), ((front + 3.2, a), (front + 3.2, b)), ((front + 3.2, b), (front + .1, b))):
            V = Wall(M, S, p, q)
            V.flat(shapely.box(0, 30.9, V.L, 34.4), 0, BLANK)
        M.level([S.w(*q) for q in ((front, a), (front, b), (front + 3.3, b), (front + 3.3, a))], S.y + 34.38, BLANK, up=False)
    for x in (m - 4.3, m - 1.45, m + 1.45, m + 4.3):
        o.column(M, W.P(min(max(x, m - 4.0), m + 4.0), 0, -.25)[::2], S.y + 30.9, S.y + 33.8, .2, "ionic", W.d, fine=fine)
    W.box(m - 4.5, m + 4.5, 33.8, 34.4, -.5, .2, TRIM)
    W.box(m - 4.6, m + 4.6, 30.5, 30.9, -.4, .45, TRIM)
    if fine:
        o.balustrade(M, [W.P(m - 4.3, 0, .15)[::2], W.P(m + 4.3, 0, .15)[::2]], S.y + 30.9, .95, every=2.9)
    W.box(m - 1.0, m + 1.0, 26.2, 29.6, 0, .95, TRIM)  # a pope's tablet on the drum's gallery
    with wearing(M, BLANK=(K.STONE, "#d8cbb2", 1.0)):
        o.arms(M, W.P(m, 0, .05)[::2], S.y + 35.2, 2.6, tuple(W.n), False)
    rows = [(33.0, 34.6)]
    _plain(M, S, (front, v1), (76.6, v1 + .2), 24, 38.4, rows, 5.2, 1.1)
    _plain(M, S, (76.6, v0 - .2), (front, v0), 24, 38.4, rows, 5.2, 1.1)
    _plain(M, S, (76.6, v1 + .2), (76.6, v0 - .2), 24, 38.4, [(27, 29), *rows], 4.2, 1.2)
    body = [(front, v0), (front, v1), (76.6, v1 + .2), (76.6, v0 - .2)]
    _mould(M, S, body, 30.6, [(0, 0), (.14, .05), (.14, .25), (0, .3)])
    top = _corbels(M, S, [(front, v0), (front, v1), (36, v1), (36, v0)], 37.2, 1.3, .45, 1.1)
    _block(M, S, top, 38.4, 38.7, BLANK, LEVEL)
    _merlons(M, S, top, 38.6, 1.5, 1.5, .5)
    P = lambda u, v, y: (*(k := S.w(u, v))[:1], S.y + y, k[1])
    for s, e in ((v0 - .5, -1), (v1 + .5, 1)):
        quad(M, [P(35.5, s, 38.3), P(77.1, s, 38.3), P(74, .4, 40.6), P(35.5, .4, 40.6)], (0, 1, 0), PITCHED)
    quad(M, [P(77.1, v0 - .5, 38.3), P(77.1, v1 + .5, 38.3), P(74, .4, 40.6)], (0, 1, 0), PITCHED)
    _crown(M, S, body, 38.45, .4, .35)
    # the tower behind, square, with teeth, the angel's block and the angel
    T = [(35.9, -8.4), (35.9, 9.4), (53.6, 9.4), (53.6, -8.4)]
    _plain(M, S, T[0], T[1], 36, 42.4, [(39.4, 41.2)], 3.4, .9)
    _plain(M, S, T[1], T[2], 30, 42.4, [(33.0, 34.6), (39.4, 41.2)], 4.2, .9)
    _plain(M, S, T[2], T[3], 36, 42.4, [(39.4, 41.2)], 4.2, .9)
    _plain(M, S, T[3], T[0], 30, 42.4, [(33.0, 34.6), (39.4, 41.2)], 4.2, .9)
    up = _corbels(M, S, T, 41.6, 1.6, .6, 1.25)
    _mould(M, S, up, 43.2, [(0, 0), (.12, .04), (.12, .22), (0, .26)])
    _block(M, S, up, 43.1, 43.4, BLANK, LEVEL)
    _merlons(M, S, up, 43.4, 2.1, 2.1, .55)
    B = [(39.6, -1.6), (39.6, 2.4), (43.4, 2.4), (43.4, -1.6)]
    _block(M, S, B, 43.3, 47.4, TRIM, TRIM)
    _mould(M, S, B, 43.4, [(.4, 0), (.4, .5), (.1, .8), (0, .9)])
    _crown(M, S, B, 47.7, .5, .45)
    _block(M, S, [(40.6, -.6), (40.6, 1.4), (42.4, 1.4), (42.4, -.6)], 47.4, 48.9, TRIM, TRIM)
    c = S.w(41.5, .4)
    _victory(M, c, S.y + 48.9, 5.0, -S.e, SHEET, 1)
    g = np.array([-S.e[1], S.e[0]])
    hand = np.array(c) - S.e * .75 - g * 1.2
    _tubes(M, [([(0, 0, 0), (.02, .4, .05), (.05, .95, .12)], [.035, .03, .008])], hand, S.y + 52.6, -S.e, 2.0, SHEET, 6)
    o.lathe(M, S.w(47, 5.6), [(.09, S.y + 43.4), (.05, S.y + 56), (0, S.y + 56.1)], 6, IRON)


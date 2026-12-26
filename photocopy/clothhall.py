"""The town halls that the cloth towns of Brabant and Flanders built when they were the richest in the north: Brussels, Leuven, Oudenaarde, and their kin.

Each is a shrine of stone the length of a street. Below, pointed arches stand open to a gallery where the town's business was done; over them two floors
of tall windows with tracery, close together, and on every pier between them a saint under a little roof; along the eaves a pierced parapet with a pinnacle
over every pier; and a steep roof of slates with rows of little gabled dormers one over another. The map tells the outline and the height, the rest is their masons'
habit. Walls that look on no street have the same windows and none of the show.
"""
from __future__ import annotations

import math
from types import SimpleNamespace

import numpy as np
import shapely

from . import gothic
from .ornament import BLANK, GLASS, HOLE, PITCHED, TRIM

BAY, LEAST, ARCADED = 4.7, 9.0, 16.5  # metres: from pier to pier, the least height that holds two floors, and an arcade under them
PLAIN = SimpleNamespace(w=lambda u, v: (u, v), y=0.0, e=np.array([1.0, 0.0]))


def fits(j, L: float, ts, ys, foot: float) -> bool:
    return bool(j.near and j.tags.get("cloth") and not j.tags.get("part")) and abs(ys[0] - ys[-1]) < 2.5 and min(ys) >= min(ys[0], ys[-1]) - .1 and min(ys) - foot > LEAST and L > .4


def _behind(W, x: float, w: float, y0: float, y1: float, deep: float, door: bool) -> None:
    """What one sees in the shade of the gallery: its back wall, with a door or a window."""
    P, half = W.P, w / 2 + .35
    W.flat(shapely.box(x - half, y0, x + half, y1), -deep, BLANK)
    g = gothic.lancet(x, w * (.62 if door else .5), y0 + (.02 if door else 1.3), y0 + (y1 - y0) * .74)
    W.flat(g, -deep + .03, HOLE if door else GLASS)
    W.plate(gothic.rib(g, .2), -deep + .14, -deep, TRIM)
    gothic.quad(W.M, [P(x - half, y0, -deep), P(x + half, y0, -deep), P(x + half, y0, 0), P(x - half, y0, 0)], (0, 1, 0), BLANK)


def _niche(W, x: float, y: float, h: float, seed: int) -> None:
    """A saint on a bracket before a pier, and the little spired roof that keeps the rain off."""
    W.box(x - .3, x + .3, y - .55, y, 0, .62, TRIM)
    W.box(x - .18, x + .18, y - 1.0, y - .55, 0, .34, TRIM)
    gothic.saint(W.M, W.P(x, 0, .42)[::2], W.S.y + y, h, W.n, seed, "t")
    c = W.P(x, 0, .4)
    gothic.pinnacle(W.M, PLAIN, c[0], c[2], .46, W.S.y + y + h + .12, 1.7, shaft=.16, leaves=0, turn=math.atan2(W.d[1], W.d[0]))


def front(j, M, p, q, d, L: float, foot: float, eave: float, ground: float, street: bool, gable: bool = False) -> None:
    """One wall of it from p to q. `gable`: the roof's end stands over it, and no parapet."""
    W = gothic.Wall(M, SimpleNamespace(w=lambda u, v: (u, v), y=ground, e=np.array([1.0, 0.0])), p, q)
    low, H = foot - ground, eave - ground
    n = max(1, round(L / BAY)) if L > 2.6 else 0
    s, turn = L / max(n, 1), math.atan2(d[1], d[0])
    arcade = H > ARCADED
    cuts = (low, H * .30, H * .635, H) if arcade else (low, H * .44, H)  # where one floor ends and the next begins
    wide = min(s - 1.35, 3.1)
    if n == 0 or wide < .8:
        W.plate(shapely.box(0, low, L, H), 0, 0, BLANK)
    else:
        show = street and arcade
        deep, xs = 2.2 if show else .75, [s * (i + .5) for i in range(n)]
        arch = min(s - .95, 3.7) if show else wide * (.6 if arcade else 1)
        rows = [(arch, .02 if show else 1.4, cuts[1] - .85)] + [(wide, y0 + .75, y1 - (.75 if y1 < H else 1.0)) for y0, y1 in zip(cuts[1:], cuts[2:])]
        for m, (w, y0, y1) in enumerate(rows):
            for i, x in enumerate(xs):
                if m == 0 and show:
                    _behind(W, x, w, y0, y1, deep, i % 4 == 2 or n < 3)
                    W.plate(gothic.rib(gothic.lancet(x, w, y0, y1), .24), .13, 0, TRIM)
                else:
                    gothic.window(W, x, w, y0, y1, 3 if street and w > 2.4 else 2)
            for i in range(0, n, 6):  # in lengths, or the cutting takes for ever
                k = min(6, n - i)
                holes = shapely.union_all([gothic.lancet(x, w, y0, y1) for x in xs[i:i + k]])
                W.plate(shapely.box(s * i, cuts[m], s * (i + k), cuts[m + 1]).difference(holes), 0, -(deep if m == 0 else .75), BLANK)
        for i in range(n + 1) if street else ():
            x = min(max(s * i, .34), L - .34)
            W.box(x - .3, x + .3, low, cuts[1] - .35, 0, .34, BLANK, top=.3)
            if 0 < i < n:
                for k, y in enumerate(cuts[1:-1]):
                    _niche(W, x, y + 1.1, 1.75, j.seed + 7 * i + 3 * k)
    for y in cuts[1:]:
        W.ledge(y, .42, .42 if y == H else .3)
    if gable:
        return
    gothic.rail(W, H, 1.35, z=.2, step=.95)
    for i in range(n + 1) if street and n else ():
        c = W.P(min(max(s * i, .3), L - .3), 0, .22)
        gothic.pinnacle(M, PLAIN, c[0], c[2], .56, ground + H - .4, 4.6 if i % n else 6.2, shaft=.46, leaves=3 if i % n else 4, turn=turn)


def dormers(M, b, rows: int = 3) -> int:
    """Rows of little gabled windows over one another up every steep side of the roof `b`, each row between the ones under it."""
    ring = np.asarray(shapely.geometry.polygon.orient(b.poly, 1.0).exterior.coords)[:, :2]
    from .ornament import out
    x0, z0, x1, z1 = b.poly.bounds
    X, Z = (v.ravel() for v in np.meshgrid(np.arange(x0, x1, .8), np.arange(z0, z1, .8)))
    on = shapely.contains_xy(b.poly, X, Z)
    if not on.any():
        return 0
    peak = float(np.max(b.top(X[on], Z[on])))
    many = 0
    for p, q in zip(ring, ring[1:]):
        L = float(math.hypot(*(q - p)))
        if L < 6:
            continue
        d = (q - p) / L
        o_ = np.asarray(out(d))
        way = -o_ if shapely.contains_xy(b.poly, *((p + q) / 2 - o_ * .6)) else o_
        face = -way
        y0 = float(b.top(*((p + q) / 2 + way * .05)))
        rise = (float(b.top(*((p + q) / 2 + way * 1.05))) - y0)
        if rise < .7 or peak - y0 < 5:
            continue
        for r in range(rows):
            h, half = 1.9 - .22 * r, .62 - .06 * r
            up = 1.1 + r * max(3.0, (peak - y0) * .24)
            if up + h + half * 1.5 > (peak - y0) * .95:
                break
            step = 4.7
            n = max(1, int((L - (2.4 if r % 2 else 0)) // step))
            for i in range(n):
                m = p + d * (L / 2 + (i - (n - 1) / 2) * step) + way * (up / rise)
                y = y0 + up
                tip = y + h + half * 1.5
                back = lambda t: way * ((t - y) / rise)  # how far in the slates have risen to the height t
                if any(abs(float(b.top(*(m + d * a + back(t)))) - t) > .12 or not shapely.contains_xy(b.poly, *(m + d * a + back(t))) for a in (-half, half) for t in (y, tip)):
                    continue  # (a hip, a valley or the ridge is in the way)
                P = lambda a, t, z=0.0: (float((v := m + d * a + face * z)[0]), t, float(v[1]))
                f3 = (float(face[0]), 0.0, float(face[1]))
                gothic.quad(M, [P(-half, y - .3), P(half, y - .3), P(half, y + h), P(-half, y + h)], f3, BLANK)
                gothic.quad(M, [P(-half - .1, y + h, .06), P(half + .1, y + h, .06), P(0, tip + .15, .06)], f3, TRIM)
                w = half * .56
                gothic.quad(M, [P(-w, y + .35, .03), P(w, y + .35, .03), P(w, y + h - .1, .03), P(0, y + h + w * .9, .1), P(-w, y + h - .1, .03)], f3, HOLE)
                for a in (-1, 1):
                    s = (float(d[0] * a), 0.0, float(d[1] * a))
                    e = m + d * a * half
                    k = e + back(y + h)
                    gothic.quad(M, [(e[0], y, e[1]), (e[0], y + h, e[1]), (k[0], y + h, k[1])], s, PITCHED)
                    ridge = m + back(tip)
                    lo = m + d * a * (half + .1)
                    k = lo + back(y + h)
                    F = P(0, tip, .1)
                    gothic.quad(M, [(float(lo[0] + face[0] * .1), y + h - .06, float(lo[1] + face[1] * .1)), F, (float(ridge[0]), tip, float(ridge[1])), (float(k[0]), y + h - .06, float(k[1]))], (s[0] * .83, .55, s[2] * .83), PITCHED)
                many += 1
    return many

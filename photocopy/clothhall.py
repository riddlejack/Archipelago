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

from . import gothic, roofs
from .ornament import BLANK, GILT, GLASS, HOLE, PITCHED, TRIM

BAY, LEAST, ARCADED = 4.7, 9.0, 16.5  # metres: from pier to pier, the least height that holds two floors, and an arcade under them
PLAIN = SimpleNamespace(w=lambda u, v: (u, v), y=0.0, e=np.array([1.0, 0.0]))


def fits(j, L: float, ts, ys, foot: float) -> bool:
    return bool(j.near and j.tags.get("cloth") and not j.tags.get("part")) and abs(ys[0] - ys[-1]) < 2.5 and min(ys) >= min(ys[0], ys[-1]) - .1 and min(ys) - foot > LEAST and L > .4


def show(j) -> tuple | None:
    """The side it was built to be looked at from: its longest run of walls on a street or a square, steps and all. (a point on it, along, into the house, from, to)"""
    if j.edges is None:
        return None
    R = roofs.rings(j.poly)[0]
    if len(R) > len(j.edges):
        R = R[:len(j.edges)]
    to = np.roll(R, -1, 0)
    d = to - R
    L = np.hypot(*d.T)
    front, best = (j.edges[:len(R), 0] == 3) & (L > .3), None
    for k in np.flatnonzero(front & (L > 5)):
        e = d[k] / L[k]
        n = np.array([-e[1], e[0]])
        if not shapely.contains_xy(j.poly, *((R[k] + to[k]) / 2 + n * .5)):
            n = -n
        off = np.abs((np.stack([R, to]) - R[k]) @ n).max(0)
        with_ = front & (off < 2.6) & (np.abs(d @ e) > .9 * L)
        got = float(L[with_].sum())
        if best is None or got > best[0]:
            ends = np.stack([R[with_], to[with_]]) @ e
            best = got, R[k], e, n, float(ends.min()), float(ends.max())
    return None if best is None or best[0] < 14 else best[1:]


def roof(j, eave: float, H: float) -> list | None:
    """One great steep roof behind the parapet of the side it shows, straight from end to end whatever steps the wall below it has, half as high as that wall; the rest
    of the house lies under lower ranges behind it. A roof told from the outline alone ran round every corner and sagged in the middle (Brussels)."""
    if (run := show(j)) is None:
        return None
    a, d, n, lo, hi = run
    base = d * lo + n * float(a @ n)
    at = lambda u, v: base + d * u + n * v
    long, across = hi - lo, []
    for u in np.linspace(.15, .85, 9) * long:
        got = shapely.LineString([at(u, 3.0), at(u, 60)]).intersection(j.poly)
        got = [g for g in getattr(got, "geoms", [got]) if not g.is_empty and g.distance(shapely.Point(at(u, 3.0))) < .2]
        across += [3 + max((g.length for g in got), default=0)]
    deep = min(float(np.median(across)), 16.0)
    if deep < 7:
        return None
    inner = max(float(v) for v in [0.0] + [(c - a) @ n for c in roofs.rings(j.poly)[0] if abs((c - a) @ n) < 2.6 and -.1 < c @ d - lo < long + .1])
    front = inner + .9  # a gutter behind the parapet, wide enough for a man
    k = float(np.clip(.52 * H / ((deep - front) / 2), 1.3, 2.4))
    band = lambda v0, v1, u0=-40.0, u1=None: shapely.Polygon([at(u0, v0), at(long + 40 if u1 is None else u1, v0), at(long + 40 if u1 is None else u1, v1), at(u0, v1)])
    steep = shapely.Polygon([at(.9, front), at(long - .9, front), at(long - .9, deep), at(.9, deep)]).intersection(j.poly)
    b = max(roofs._parts(steep, 20), key=lambda g: g.area, default=None)
    if b is None:
        return None
    o, z = at(.9, front), at(long - .9, deep)
    side = lambda way, by, slope: (slope * way[0], slope * way[1], eave - slope * float(by @ way))
    out = [roofs.Block(b, [side(n, o, k), side(-n, z, k), side(d, o, 2.6), side(-d, z, 2.6)], roofs.HIP)]
    gutter = j.poly.difference(b).intersection(band(-9, deep - .01, -.5, long + .5))
    flat = lambda g: roofs.Block(g, [(0, 0, eave)], roofs.HIP)
    out += [flat(g) for g in roofs._parts(gutter, .02)]
    for g in roofs._parts(j.poly.difference(b).difference(gutter), .02):
        out += roofs.ranges(g, eave, 1.1, 11.0) if g.area > 40 and g.buffer(-2).area > 8 else [flat(g)]
    return out


def door(j) -> tuple[np.ndarray, int] | None:
    """Where its great door is: under the tower, if a short wall stands forth in the middle of the front, or in the middle of the longest wall. (that wall's middle, how many bays)"""
    if (run := show(j)) is None:
        return None
    a, d, n, lo, hi = run
    R = roofs.rings(j.poly)[0]
    walls = []
    for p, q in zip(R, np.roll(R, -1, 0)):
        L, m = float(np.hypot(*(q - p))), (p + q) / 2
        if L > 4.2 and abs((q - p) @ d) > .9 * L and abs((m - a) @ n) < 2.6 and lo <= m @ d <= hi:
            walls.append((L, m, abs((m @ d - lo) / (hi - lo) - .5)))
    if not walls:
        return None
    short = [t for t in walls if round(t[0] / BAY) < 2 and t[2] < .35]
    return (min(short, key=lambda t: t[2]) if short else max(walls, key=lambda t: t[0]))[1], bool(short)


def turret(M, c, r: float, foot: float, eave: float, high: float) -> None:
    """At a corner of the front: eight sides of stone grow out of the wall over the arcade, and go on above the eaves in two storeys, each with its gallery, to a spire."""
    turn = math.pi / 8
    ring = lambda R, y0, y1, kind=TRIM: M.turned(c, [(r * .8, y0 - R + r * .8), (R, y0), (R, y1), (r * .6, y1)], 8, kind, start=turn)
    M.turned(c, [(.12, foot - 1.9), (r * .55, foot - 1.0), (r * 1.06, foot - .25), (r * 1.06, foot), (r, foot + .1), (r, eave + high * .40)], 8, BLANK, start=turn)
    for y in (foot + (eave - foot) * .46, eave):
        ring(r * 1.13, y - .2, y + .15)

    def storey(R: float, y0: float, y1: float) -> None:
        for k in range(8):
            t = turn + (k + np.array([1, 0])) * math.pi / 4
            p, q = (np.array(c) + R * np.array([math.cos(s), math.sin(s)]) for s in t)
            W = gothic.Wall(M, SimpleNamespace(w=lambda u, v: (u, v), y=y0, e=np.array([1.0, 0.0])), p, q)
            if W.n @ ((p + q) / 2 - np.array(c)) < 0:
                W = gothic.Wall(M, W.S, q, p)
            g = gothic.lancet(W.L / 2, W.L * .52, .5, y1 - y0 - .45)
            W.flat(g, .03, HOLE)
            W.plate(gothic.rib(g, .10), .12, 0, TRIM)

    def gallery(R: float, y: float) -> None:
        ring(R, y - .12, y + .12)
        t = turn + np.arange(9) * math.pi / 4
        P = np.array(c) + (R - .1) * np.column_stack([np.cos(t), np.sin(t)])
        for p, q in zip(P, P[1:]):
            W = gothic.Wall(M, SimpleNamespace(w=lambda u, v: (u, v), y=y, e=np.array([1.0, 0.0])), p, q)
            gothic.rail(W, .1, .95, step=.55)
            gothic.pinnacle(M, PLAIN, p[0], p[1], .2, y, 2.0, shaft=.55, leaves=0, turn=turn)

    a, b, s = eave + high * .40, eave + high * .66, r * .66
    storey(r, eave + .3, a)
    gallery(r * 1.32, a)
    M.turned(c, [(s, a), (s, b)], 8, BLANK, start=turn)
    storey(s, a + .1, b)
    gallery(s * 1.38, b)
    tip = eave + high
    M.turned(c, [(s * .84, b), (s * .84, b + .4), (s * .10, tip - .3), (0, tip - .3)], 8, BLANK, start=turn)
    for k in range(8):  # leaves of stone up the edges
        t = turn + k * math.pi / 4
        way = np.array([math.cos(t), math.sin(t)])
        for f in (.25, .5, .75):
            R = s * (.84 - .74 * f)
            gothic.leaf(M, tuple(np.array(c) + way * R), b + .4 + (tip - b - .7) * f, .22, way)
    M.turned(c, [(.05, tip - .4), (.17, tip - .1), (.17, tip + .08), (.03, tip + .3), (.03, tip + 1.3), (0, tip + 1.3)], 6, GILT)


def corners(j, M) -> int:
    """The turrets at both ends of the front."""
    H = j.height
    if H <= ARCADED or (run := show(j)) is None:
        return 0
    if told := j.tags.get("turrets"):  # somebody drew where they stand
        for x, z, r in told:
            turret(M, (x, z), min(r, 1.7), j.ground + H * .30 + 1.6, j.ground + H, .74 * H)
        return len(told)
    a, d, n, lo, hi = run
    R, many = roofs.rings(j.poly)[0], 0
    for u, s in ((lo, 1), (hi, -1)):
        c = min(R, key=lambda q: abs(q @ d - u) + 2 * max(0.0, abs((q - a) @ n) - 2.6))  # the corner itself
        turret(M, tuple(c + (d * s + n) * .5), 1.45, j.ground + H * .30 + 1.6, j.ground + H, .74 * H)
        many += 1
    return many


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
    arcade = H > ARCADED and bool(j.tags.get("belfried"))  # a gallery goes with a tower (Brussels, Oudenaarde); without one it stands on a closed floor (Leuven, Bruges)
    cuts = (low, H * .30, H * .635, H) if H > ARCADED + 1.5 or arcade else (low, H * .44, H)  # where one floor ends and the next begins
    wide = min(s - 1.35, 3.1)
    if n == 0 or wide < .8:
        W.plate(shapely.box(0, low, L, H), 0, 0, BLANK)
    else:
        show = street and arcade
        deep, xs = 2.2 if show else .75, [s * (i + .5) for i in range(n)]
        arch = min(s - .95, 3.7) if show else wide * (.6 if len(cuts) > 3 and not street else 1)
        gate = None  # the great door
        if street and (at := door(j)) is not None and math.hypot(*((np.asarray(p) + q) / 2 - at[0])) < 1.5:
            gate = n // 2
        rows = [(arch, .02 if show else 1.4, cuts[1] - .85)] + [(wide, y0 + .75, y1 - (.75 if y1 < H else 1.0)) for y0, y1 in zip(cuts[1:], cuts[2:])]
        for m, (w, y0, y1) in enumerate(rows):
            for i, x in enumerate(xs):
                if m == 0 and i == gate:
                    gothic.portal(W, x, min(s - .5, 4.8), y1 + .45, 1.8, seed=j.seed % 7)
                elif m == 0 and show:
                    _behind(W, x, w, y0, y1, deep, i % 4 == 2 or n < 3)
                    W.plate(gothic.rib(gothic.lancet(x, w, y0, y1), .24), .13, 0, TRIM)
                else:
                    gothic.window(W, x, w, y0, y1, 3 if street and w > 2.4 else 2)
            for i in range(0, n, 6):  # in lengths, or the cutting takes for ever
                k = min(6, n - i)
                holes = shapely.union_all([gothic.lancet(x, min(s - .5, 4.8), -.6, y1 + .45, 9) if m == 0 and i + e == gate else gothic.lancet(x, w, y0, y1) for e, x in enumerate(xs[i:i + k])])
                W.plate(shapely.box(s * i, cuts[m], s * (i + k), cuts[m + 1]).difference(holes), 0, -(deep if m == 0 else .75), BLANK)
        for i in range(n + 1) if street else ():
            x = min(max(s * i, .34), L - .34)
            W.box(x - .3, x + .3, low, cuts[1] - .35, 0, .34, BLANK, top=.3)
            if 0 < i < n or n == 1 and gate == 0:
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

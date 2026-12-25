"""Carves the figures that stand along the tops and in the niches of churches and palaces: people in robes and cloaks, modelled here as
solids that melt into one another and cut into triangles twice, once for near and once for far.

    pip install numpy scipy fast-simplification
    python library/make/carved.py            writes photocopy/library/carved.npz

Nobody is copied: they are types that stand on such buildings everywhere, a man with a cross, one with a book, a woman with folded hands.
Everything is measured in heights of the figure, from its feet; it looks along +z.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

OUT = Path(__file__).resolve().parents[2] / "photocopy" / "library" / "carved.npz"
FINE = 150  # cells to a figure's height
NEAR, FAR = 2400, 700  # triangles


def blend(a, b, k):
    """Two solids melted together over a reach of k."""
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def cut(a, b, k):
    return -blend(-a, b, k)


def limb(P, a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    t = np.clip(((P - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(P - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)


def egg(P, c, r):
    r = np.array(r, float)
    q = np.linalg.norm((P - np.array(c, float)) / r, axis=-1)
    return (q - 1) * r.min()


def slab(P, c, half, turn=0.0, tip=0.0, soft=.004):
    """A block with softened edges, turned about the upright and tipped toward the viewer."""
    q = P - np.array(c, float)
    s, k = np.sin(turn), np.cos(turn)
    q = np.stack([q[..., 0] * k - q[..., 2] * s, q[..., 1], q[..., 0] * s + q[..., 2] * k], -1)
    s, k = np.sin(tip), np.cos(tip)
    q = np.stack([q[..., 0], q[..., 1] * k - q[..., 2] * s, q[..., 1] * s + q[..., 2] * k], -1)
    d = np.abs(q) - np.array(half, float) + soft
    return np.linalg.norm(np.maximum(d, 0), axis=-1) + np.minimum(d.max(-1), 0) - soft


def ridge(x, sharp=.7):
    """Folds of heavy cloth: round backs, narrow deep valleys."""
    return np.abs(np.sin(x)) ** sharp


def figure(P, *, side=1, right="cross", left="book", woman=False, beard=True, seed=0):
    """How far each point lies from one figure. `side` is the leg it stands on, +1 its left (the viewer's right)."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    r = np.random.default_rng(seed)
    f0, f1, f2, f3 = r.uniform(0, 6.28, 4)
    # the hip goes out over the standing leg, the shoulders lean back the other way
    mid = np.interp(y, [0, .12, .30, .52, .66, .80, .92, 1], np.array([.4, .5, .8, 1.0, .5, -.2, .1, .15]) * .030 * side)
    deep = np.interp(y, [0, .30, .52, .70, .82, 1], [0, .008, .004, -.004, -.010, .012])
    X, Z = x - mid, z - deep
    a = np.arctan2(X, Z)  # 0 to the front
    up = lambda t, v: np.interp(y, t, v)
    rx = up([0, .02, .10, .28, .42, .52, .62, .70, .775, .815, .84, .87], [.128, .130, .114, .104, .110, .114, .094, .104, .126, .108, .052, .036])
    rz = up([0, .02, .10, .28, .42, .52, .62, .70, .775, .815, .84, .87], [.104, .106, .092, .086, .088, .088, .074, .082, .074, .056, .044, .036])
    if woman:
        rx, rz = rx * up([0, .5, .62, .78, .84], [1.06, 1.02, .90, .88, 1]), rz * up([0, .5, .62, .70, .84], [1.05, 1, .92, 1.10, 1])
    # the robe falls in long folds from the belt, deeper as they go down; they wander, and die out over the forward knee
    knee = np.exp(-(((x + side * .050) / .040) ** 2 + ((y - .285) / .13) ** 2)) * (Z > 0)
    fall = up([0, .06, .30, .50, .60, .64], [.022, .023, .017, .009, .003, 0])
    wander = .55 * np.sin(y * 9 + f0) + .9 * y
    k = ridge(a * 5.5 + wander + f1) * .62 + ridge(a * 9.5 - .7 * wander + f2, .8) * .38
    body = np.sqrt((X / rx) ** 2 + (Z / rz) ** 2)
    d = (body - 1) * np.minimum(rx, rz) * .92 - fall * (k - .55) * (1 - .8 * knee)
    chest = up([.60, .64, .76, .82], [0, 1, 1, 0])
    d -= chest * .013 * (ridge((X * 40 + np.abs(X) * (y - .6) * 90) * (1 + .1 * np.sin(y * 20)) + f3, .8) - .5) * (Z > -.02)  # drawn in at the belt, fanning out to the shoulders
    d = blend(d, limb(P, (-side * .048, .47, .030), (-side * .060, .285, .082), .050, .036), .045)  # the free leg shows through
    d = np.maximum(np.maximum(d, -y + .004), y - .85)
    d = blend(d, egg(P, (-side * .066, .018, .118), (.026, .020, .052)), .012)  # and its foot comes out under the hem
    d = blend(d, egg(P, (side * .046, .018, .096), (.026, .020, .046)), .012)
    belt = np.abs(y - .628 + .010 * np.cos(a)) - .010
    d = blend(d, np.maximum((body - 1.035) * .075, belt), .008)

    # a cloak over the left shoulder, across the body and round the right hip, its edge standing off the robe
    edge = .60 + 1.55 * (x + .010) * 1.0 + .012 * np.sin(x * 60 + f1)  # above this line the robe shows
    low = .16 + .55 * np.clip(-x + .02, -.1, .2) + .020 * np.sin(a * 6 + f2)  # and below this one
    over = np.where(Z > -.02, np.minimum(edge - y, y - low), y - .10 - .02 * np.sin(a * 7))
    drape = ridge((y * .86 - x * .70) * 52 + 2.2 * np.sin(x * 14 + f3) + f0, .75) * .60 + ridge((y * .9 - x * .45) * 83 + f2, .8) * .40
    hang = ridge(a * 8 + 1.2 * np.sin(y * 8) + f3)
    thick = .012 + .015 * np.where(Z > -.02, drape, hang)
    cloak = np.maximum((body - 1) * np.minimum(rx, rz) * .92 - thick, -over * .55)
    cloak = np.maximum(cloak, y - .812)
    d = blend(d, cloak, .004)
    roll = limb(P, (.112, .795, .000), (-.106, .455, .050), .021, .024) - .006 * ridge((x - y) * 60 + f1)  # the edge rolled over on itself
    d = blend(d, np.maximum(roll, -(Z + .05)), .012)

    # arms in wide sleeves
    def arm(s, elbow, hand, sleeve=.040):
        nonlocal d
        sh = (s * .112, .775, -.004)
        wave = .006 * ridge(np.linalg.norm(P - np.array(elbow), axis=-1) * 70 + f1 * s)
        d = blend(d, limb(P, sh, elbow, .043, .040) - wave, .018)
        w = np.array(elbow) + .62 * (np.array(hand) - np.array(elbow))
        d = blend(d, limb(P, elbow, w, .037, sleeve) - wave, .014)
        d = blend(d, limb(P, elbow, hand, .021, .0145), .006)
        d = blend(d, egg(P, np.array(hand) + (np.array(hand) - np.array(elbow)) * .14, (.017, .023, .017)), .008)
        # cloth hanging from the forearm
        m = np.array(elbow) * .35 + w * .65
        for q, l, t in ((0, .105, .019), (.55, .075, .015)):
            c = m + (np.array(elbow) - w) * q
            d = blend(d, limb(P, c, c - np.array([0, l, .012]), .026, t * .5) - .005 * ridge(x * 110 + z * 90 + f2), .026)

    top = {"cross": ((-.158, .640, .030), (-.170, .735, .105)), "raised": ((-.190, .690, .040), (-.205, .860, .085)), "breast": ((-.150, .625, .040), (-.030, .715, .108)),
           "out": ((-.170, .640, .050), (-.245, .665, .150)), "folded": ((-.130, .620, .050), (-.012, .725, .128))}[right]
    arm(-1, *top)
    bot = {"book": ((.158, .615, .030), (.070, .600, .125)), "side": ((.165, .610, -.004), (.150, .455, .060)), "folded": ((.130, .620, .050), (.012, .725, .128)), "keys": ((.158, .620, .030), (.090, .655, .135))}[left]
    arm(1, *bot)
    if right == "cross":
        c, w = np.array(top[1]) + (-.006, 0, .014), .0105
        d = np.minimum(d, slab(P, (c[0], .52, c[2]), (w, .52, w)))
        d = np.minimum(d, slab(P, (c[0], .925, c[2]), (.085, w, w)))
    if left == "book":
        d = np.minimum(d, slab(P, (.075, .640, .148), (.045, .058, .014), turn=-.35, tip=-.35))
    if left == "keys":
        d = np.minimum(d, limb(P, (.095, .67, .155), (.080, .54, .165), .0075, .0075))
        d = np.minimum(d, slab(P, (.092, .552, .165), (.020, .014, .005)))

    # neck, head, face
    hx, hz = mid.mean() * 0 + side * .006, .018
    turn = -side * .35
    s, k = np.sin(turn), np.cos(turn)
    q = P - np.array([hx, .925, hz])
    H = np.stack([q[..., 0] * k - q[..., 2] * s, q[..., 1], q[..., 0] * s + q[..., 2] * k], -1)
    d = blend(d, limb(P, (side * -.004, .80, -.004), (hx, .90, .012), .034, .030), .020)
    head = egg(H, (0, .008, 0), (.046, .060, .054))
    head = blend(head, egg(H, (0, -.030, .018), (.033, .034, .036)), .020)  # the jaw
    head = blend(head, limb(H, (0, .012, .050), (0, -.010, .063), .0055, .0095), .008)  # the nose
    for e in (-1, 1):
        head = cut(head, egg(H, (e * .0175, .010, .056), (.0125, .0085, .011)), .007)  # the eyes lie deep
    head = blend(head, limb(H, (-.024, .021, .046), (.024, .021, .046), .006, .006), .007)  # under a brow
    hair = egg(H, (0, .016, -.012), (.053, .062, .056)) - .005 * ridge(np.arctan2(H[..., 0], H[..., 2]) * 7 + H[..., 1] * 60)
    hair = np.maximum(hair, H[..., 2] - .034 + .30 * np.clip(.030 - H[..., 1], -.03, .1))
    head = blend(head, hair, .006)
    if woman:  # a veil over the hair and down the back
        veil = np.maximum(egg(H, (0, -.010, -.014), (.066, .092, .068)), H[..., 2] - .030) - .005 * ridge(H[..., 0] * 80 + H[..., 1] * 20)
        head = blend(head, veil, .010)
        d = blend(d, limb(P, (hx, .90, -.030), (0, .60, -.075), .050, .075) - .008 * ridge(x * 70 + f0), .030)
    elif beard:
        head = blend(head, egg(H, (0, -.062, .034), (.026, .042, .022)) - .004 * ridge(H[..., 0] * 160), .012)
        head = blend(head, egg(H, (0, -.030, -.030), (.050, .045, .034)) - .004 * ridge(H[..., 0] * 110), .014)
    return blend(d, head, .010)


CAST = [dict(side=1, right="cross", left="side", seed=3), dict(side=-1, right="raised", left="book", seed=8), dict(side=1, right="breast", left="book", beard=False, seed=12),
        dict(side=-1, right="out", left="keys", seed=21), dict(side=1, right="folded", left="folded", woman=True, seed=5), dict(side=-1, right="cross", left="book", seed=30)]


TALL = 2.5  # of a capital, in radii of the neck it stands on


class Sheets:
    """Curved sheets of points sewn into triangles: for what is too crisp to be carved out of a field."""

    def __init__(self):
        self.p, self.n, self.t, self.many = [], [], [], 0
        self.soot = []  # how much dirt lies in a sheet's own folds, which are too fine to shade one another

    def add(self, G, round_=False, flip=False, soot=None):
        """A grid of points, rows by columns, seen from the side where rows go up and columns to the right. `round_`: the last column meets the first."""
        G = np.asarray(G, float)
        r, c = G.shape[:2]
        k = np.arange(r * c).reshape(r, c)
        if round_:
            k = np.concatenate([k, k[:, :1]], 1)
        a, b, d, e = (q.ravel() for q in (k[:-1, :-1], k[:-1, 1:], k[1:, 1:], k[1:, :-1]))
        t = np.concatenate([np.stack([a, b, d], 1), np.stack([a, d, e], 1)])
        self.patch(G.reshape(-1, 3), t[:, ::-1] if flip else t, soot)

    def patch(self, p, t, soot=None):
        g = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
        t, g = t[np.linalg.norm(g, axis=1) > 1e-9], g[np.linalg.norm(g, axis=1) > 1e-9]
        n = np.zeros_like(p)
        for i in range(3):
            np.add.at(n, t[:, i], g)
        self.p.append(p)
        self.soot.append(np.zeros(len(p)) if soot is None else np.ravel(soot))
        self.n.append(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9))
        self.t.append(t + self.many)
        self.many += len(p)

    def all(self):
        return np.concatenate(self.p), np.concatenate(self.n), np.concatenate(self.t), np.concatenate(self.soot)


def spun(G, a):
    """A sheet drawn as (across, up, out) turned to face the way a, round the middle. With a pair for a, it is then moved by the second of them."""
    a, by = a if isinstance(a, tuple) else (a, 0.0)
    x, y, z = np.moveaxis(np.asarray(G, float), -1, 0)
    return np.stack([x * np.cos(a) + z * np.sin(a), y, z * np.cos(a) - x * np.sin(a)], -1) + by


def _path(P, n):
    """n points evenly along a line."""
    P = np.asarray(P, float)
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
    return np.stack([np.interp(np.linspace(0, s[-1], n), s, P[:, i]) for i in range(2)], -1)


TEETH = [.60, .84, .76, .97, .86, 1.0, .90, .88]  # the edge of one lobe of a leaf, from the eye between it and the one below up to the next


def _leaf(M, at, foot, head, out, wide, lobes, cols, teeth=True):
    """One acanthus leaf, solid: up along the bell, out, and rolled over at the tip, with the stone left standing under it; its edge cut into lobes and
    those into teeth, a vein to each."""
    bell = lambda y: np.interp(y, [0, .9, 1.7, 2.1], [1.0, 1.03, 1.12, 1.3])
    roll = .13 * (head - foot)
    up = np.linspace(foot, head - roll, 24)
    t = (up - foot) / (head - foot)
    line = np.stack([bell(up) + .07 + .08 * t + out * np.clip((t - .42) / .58, 0, 1) ** 2 * .9, up], -1)
    a = np.linspace(np.pi * .90, -np.pi * .22, 12)
    line = np.concatenate([line, line[-1] + (roll, 0) + np.stack([roll * np.cos(a), roll * np.sin(a)], -1)])
    each = np.array(TEETH) if teeth else np.array([.74, 1.0, .92])
    rows = lobes * len(each) + 1
    edge = np.append(np.tile(each, lobes), .8)
    C = _path(line, rows)
    T = np.gradient(C, axis=0)
    N = np.stack([T[:, 1], -T[:, 0]], -1) / np.linalg.norm(T, axis=1, keepdims=True)  # away from the bell
    v, u = np.linspace(0, 1, rows)[:, None], np.linspace(-1, 1, cols)[None]
    inlobe = (np.arange(rows) % len(each) / len(each))[:, None]
    half = wide * np.interp(v, [0, .12, .45, .75, .90, 1], [.84, 1.0, 1.10, 1.0, .80, .60]) * edge[:, None]
    # a stout rib up the middle; to each lobe a groove that runs out and up; the sides lie back against the bell, and under the roll they droop
    fold = np.cos(2 * np.pi * (inlobe - .5 + (1 - np.abs(u)) * .5)) * np.minimum(np.abs(u) * 2, 1)
    lift = .10 * np.exp(-(u / .20) ** 2) + .060 * fold * (1 - .4 * v ** 3) - .05 * u ** 4 * (1 - v)
    G = np.empty((rows, cols, 3))
    G[..., 0] = half * u
    G[..., 1] = C[:, 1:] + N[:, 1:] * lift + .05 * wide * np.abs(u) * (inlobe > 0) - .10 * wide * u ** 2 * v ** 2  # the teeth point up
    G[..., 2] = C[:, :1] + N[:, :1] * lift
    M.add(spun(G, at), soot=np.clip(-fold, 0, 1) * .55 + .15 * (np.abs(np.abs(u) - .33) < .05) if teeth else None)
    # its underside runs slantwise from the bell to the end of the roll, and its edges are as thick as the stone between
    k = int(rows * .42)
    s = np.linspace(0, 1, rows - k)[:, None]
    low = np.array([bell(C[k, 1]), C[k, 1] - .04])
    under = low + (C[-1] - low) * s + np.array([-.05, .07]) * np.sin(np.pi * s)
    B = G[k:, :: 2 if cols > 5 else 1].copy()
    w, q = u[:, :: 2 if cols > 5 else 1], fold[k:, :: 2 if cols > 5 else 1]
    B[..., 0] *= 1 - .22 * np.sin(np.pi * s)
    rib = (.07 * (w == 0) - .07 * q * (np.abs(w) < 1)) * np.sin(np.pi * s) ** .5 if teeth else 0
    B[..., 1], B[..., 2] = under[:, 1:] - .10 * wide * w ** 2 * v[k:] ** 2 - rib, under[:, :1] + rib * .6
    M.add(spun(B, at), flip=True)
    for e, flip in ((0, True), (-1, False)):
        M.add(spun(np.stack([G[k:, e], B[:, e]], 1), at), flip=flip)
    for e, flip in ((0, True), (-1, False)):  # below, the edge goes straight back into the bell
        Q = G[: k + 1, e].copy()
        Q[:, 2] = bell(Q[:, 1]) - .06
        M.add(spun(np.stack([G[: k + 1, e], Q], 1), at), flip=flip)


def _scroll(M, turn, stalk, eye, r0, r1, turns, width, thick, steps, across=False, side=1):
    """A ribbon that rises from the bell and winds itself up. It lies in the plane of up and out, or of up and across."""
    start = np.arctan2(*(np.array(stalk[-1]) - eye)[::-1])
    a = start - np.linspace(0, turns * 2 * np.pi, steps)
    r = r0 + (r1 - r0) * np.linspace(0, 1, steps) ** .8
    r[0] = np.hypot(*(np.array(stalk[-1]) - eye))
    wind = np.stack([eye[0] + r * np.cos(a), eye[1] + r * np.sin(a)], -1)
    line = np.concatenate([_path(stalk, max(3, steps // 3))[:-1], wind])
    T = np.gradient(line, axis=0)
    N = np.stack([-T[:, 1], T[:, 0]], -1) / np.linalg.norm(T, axis=1, keepdims=True)  # outward of the winding
    thin = np.interp(np.linspace(0, 1, len(line)), [0, .3, 1], [1.2, 1.0, .55])[:, None] * thick
    ring = np.array([(-1, 0), (-1, 1), (-.6, .6), (.6, .6), (1, 1), (1, 0)] if steps > 12 else [(-1, 0), (-1, 1), (1, 1), (1, 0)], float)
    s, o = ring[:, 0][None] * width, ring[:, 1][None] * thin
    f, y = line[:, :1] + N[:, :1] * o, line[:, 1:] + N[:, 1:] * o
    # flat across every edge of the ribbon, round along it
    put = lambda f, y, s: np.stack([side * f, y, np.broadcast_to(across, f.shape)], -1) + np.stack([0 * s, 0 * s, s], -1) if across else np.stack([np.broadcast_to(s, f.shape), y, f], -1)
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        G = np.stack([put(f[:, i], y[:, i], np.broadcast_to(s[:, i], f[:, i].shape)), put(f[:, j], y[:, j], np.broadcast_to(s[:, j], f[:, j].shape))], 1)
        M.add(spun(G, turn), flip=side < 0 if across else True)
    # a web between the windings, and the eye
    b = np.linspace(0, 2 * np.pi, 13 if steps > 12 else 7)[:-1]
    for e in (-1, 1):
        for q, w in ((r0 * .93, width * .5), (r1 * 1.25, width * 1.08)):
            p = put(np.concatenate([[eye[0]], eye[0] + q * np.cos(b)]), np.concatenate([[eye[1]], eye[1] + q * np.sin(b)]), np.full(len(b) + 1, e * w))
            k = np.arange(len(b))
            t = np.stack([0 * k, 1 + k, 1 + (k + 1) % len(b)], 1)
            p = spun(p, turn)
            way = spun(np.array([0, 0, e]) if across else np.array([e, 0, 0]), turn[0] if isinstance(turn, tuple) else turn)
            if np.cross(p[t[0, 1]] - p[0], p[t[0, 2]] - p[0]) @ way < 0:
                t = t[:, ::-1]
            M.patch(p, t)


def capital(fine: bool):
    """A leafy capital: a bell with two rows of eight acanthus leaves, a scroll under each corner of a hollow-sided slab, two small ones and a
    flower in the middle of each side. Measured in radii of the shaft's neck; it stands on y = 0."""
    M = Sheets()
    a = np.linspace(0, 2 * np.pi, 25 if fine else 9)[:-1]
    turned = lambda rows: M.add([[(r * np.sin(q), y, r * np.cos(q)) for q in a] for r, y in rows], round_=True)
    turned([(.98, .05), (1.0, .9), (1.10, 1.6), (1.30, 2.05), (1.36, 2.16)][:: 1 if fine else 2])
    b = np.linspace(-np.pi / 2, np.pi / 2, 6 if fine else 3)
    turned([(1.02 + .075 * np.cos(q), .06 + .075 * np.sin(q)) for q in b])
    lobes, cols = (4, 7) if fine else (2, 3)
    for i in range(8):
        _leaf(M, i * np.pi / 4, .08, 1.00, .30, .42, lobes, cols, fine)
    for i in range(8):
        _leaf(M, (i + .5) * np.pi / 4, .50, 1.66, .38, .40, lobes, cols, fine)
    for i in range(4):  # the sheaths the scrolls grow from
        for e in (-1, 1):
            _leaf(M, (i + .5) * np.pi / 2 + e * .36, 1.18, 2.04, .26, .27, lobes // 2, cols - 2 if fine else cols, fine)
    for i in range(4):
        _scroll(M, (i + .5) * np.pi / 2, [(1.05, 1.15), (1.14, 1.6), (1.36, 1.96), (1.66, 2.12)], np.array([1.84, 1.83]), .30, .07, 1.7, .135, .075, 20 if fine else 8)
        for e in (-1, 1):
            _scroll(M, i * np.pi / 2, [(.52, 1.2), (.47, 1.65), (.38, 1.98)], np.array([.25, 1.87]), .19, .05, 1.35, .09, .05, 11 if fine else 6, across=1.36, side=e)
        # the flower on the slab
        u, v = np.linspace(0, 2 * np.pi, 16 if fine else 6)[:-1], np.linspace(1, 0, 3 if fine else 2)
        M.add(spun([[((R := .25 * q * (.78 + .22 * np.cos(5 * w) * q)) * np.sin(w), 2.31 + R * np.cos(w), 1.50 + .10 * np.sin(np.pi * q ** .8) + .06 * (q == 0)) for w in u] for q in v], i * np.pi / 2), round_=True, flip=True)
    # the slab, its sides hollowed, its corners cut off
    edge = []
    for i in range(4):
        for s in np.linspace(-1.52, 1.52, 9 if fine else 5):
            edge.append(spun(np.array([s, 0, 1.40 + .20 * s * s]), i * np.pi / 2))
    edge = np.array(edge)
    away = edge[:, [0, 2]] / np.linalg.norm(edge[:, [0, 2]], axis=1, keepdims=True)
    lay = lambda y, o: np.stack([edge[:, 0] + away[:, 0] * o, np.full(len(edge), y), edge[:, 2] + away[:, 1] * o], -1)
    for low, high in (((2.14, -.16), (2.16, -.10)), ((2.16, -.10), (2.29, -.04)), ((2.29, -.04), (2.29, .03)), ((2.29, .03), (2.36, .07)), ((2.36, .07), (TALL, .07))) if fine else (((2.14, -.12), (2.30, .02)), ((2.30, .02), (TALL, .07))):
        M.add([lay(*low), lay(*high)], round_=True)
    for y, o, flip in ((2.14, -.16 if fine else -.12, True), (TALL, .07, False)):
        p = np.concatenate([[(0, y, 0)], lay(y, o)])
        k = np.arange(len(edge))
        t = np.stack([0 * k, 1 + k, 1 + (k + 1) % len(edge)], 1)
        M.patch(p, t[:, ::-1] if flip else t)
    return M.all()


def flat_capital(fine: bool):
    """The same for a flat column: two leaves abreast and one round each side, over them one in the middle and one on each corner, and under the corners of the
    slab the great scrolls, which stand out to the sides as well as forward. One across is half the column's width, its face lies at nought; it runs back to -1.1."""
    M = Sheets()
    lobes, cols = (4, 7) if fine else (2, 3)

    def shell(rows):  # (half its width, its face, height): the front and both sides, seen from outside
        M.add([[(-w, y, -1.1), (-w, y, z), (-w * .5, y, z), (0, y, z), (w * .5, y, z), (w, y, z), (w, y, -1.1)] for w, z, y in rows])
    shell([(1.0, .0, .05), (1.0, .0, .9), (1.03, .08, 1.6), (1.12, .24, 2.05), (1.16, .29, 2.16)][:: 1 if fine else 2])
    b = np.linspace(-np.pi / 2, np.pi / 2, 6 if fine else 3)
    shell([(1.01 + .075 * np.cos(q), .01 + .075 * np.cos(q), .06 + .075 * np.sin(q)) for q in b])
    for s in (-1, 1):
        _leaf(M, (0., np.array([s * .49, 0, -.97])), .08, 1.00, .30, .46, lobes, cols, fine)
        _leaf(M, (s * np.pi / 2, np.array([0, 0, -.44])), .08, 1.00, .28, .42, lobes, cols, fine)
        corner = (s * np.pi / 4, np.array([s * -.02, 0, -.84]))
        _leaf(M, corner, .50, 1.66, .38, .40, lobes, cols, fine)
        _leaf(M, (s * (np.pi / 4 - .36), corner[1]), 1.18, 2.04, .26, .27, lobes // 2, cols - 2 if fine else cols, fine)
        _scroll(M, corner, [(1.05, 1.15), (1.14, 1.6), (1.36, 1.96), (1.66, 2.12)], np.array([1.84, 1.83]), .30, .07, 1.7, .135, .075, 20 if fine else 8)
        _scroll(M, (0., np.array([0, 0, -.98])), [(.52, 1.2), (.47, 1.65), (.38, 1.98)], np.array([.25, 1.87]), .19, .05, 1.35, .09, .05, 11 if fine else 6, across=1.36, side=s)
    _leaf(M, (0., np.array([0, 0, -.97])), .45, 1.66, .44, .36, lobes, cols, fine)
    u, v = np.linspace(0, 2 * np.pi, 16 if fine else 6)[:-1], np.linspace(1, 0, 3 if fine else 2)
    M.add([[((R := .25 * q * (.78 + .22 * np.cos(5 * w) * q)) * np.sin(w), 2.31 + R * np.cos(w), .56 + .10 * np.sin(np.pi * q ** .8) + .06 * (q == 0)) for w in u] for q in v], round_=True, flip=True)
    front = [(x, .44 + .20 * (x / 1.4) ** 2) for x in np.linspace(-1.40, 1.40, 9 if fine else 5)]
    side = [(1.50, .52), (1.36, .0), (1.30, -.5), (1.28, -1.1)]
    edge = np.array([(-x, z) for x, z in side[::-1]] + front + side)
    t = np.gradient(edge, axis=0)
    away = np.stack([-t[:, 1], t[:, 0]], -1) / np.linalg.norm(t, axis=1, keepdims=True)
    away[[0, -1]] = (-1, 0), (1, 0)
    lay = lambda y, o: np.stack([edge[:, 0] + away[:, 0] * o, np.full(len(edge), y), edge[:, 1] + away[:, 1] * o], -1)
    for low, high in (((2.14, -.16), (2.16, -.10)), ((2.16, -.10), (2.29, -.04)), ((2.29, -.04), (2.29, .03)), ((2.29, .03), (2.36, .07)), ((2.36, .07), (TALL, .07))) if fine else (((2.14, -.12), (2.30, .02)), ((2.30, .02), (TALL, .07))):
        M.add([lay(*low), lay(*high)])
    for y, o, flip in ((2.14, -.16 if fine else -.12, True), (TALL, .07, False)):
        p = np.concatenate([[(0, y, -1.1)], lay(y, o)])
        k = np.arange(len(edge) - 1)
        t = np.stack([0 * k, 1 + k, 2 + k], 1)
        M.patch(p, t[:, ::-1] if flip else t)
    return M.all()


def scrollwork(near=5200, far=1300, cells=130):
    """A panel of running scrolls, two wide and one high, looking along +z: a stem that waves from the middle of one end to the middle of the other, so that panels
    can be laid end to end; in each of its bends a tendril rolled up round a flower; and leaves that grow out of them wherever there is room, until it is full."""
    import fast_simplification
    x, y = np.meshgrid(np.linspace(-1, 1, 2 * cells + 1), np.linspace(0, 1, cells + 1), indexing="ij")
    H = np.zeros(x.shape)
    stems = []

    def stalk(P, r, high=1.0, groove=0.0):
        """Half a round stem along points P, r thick at each of them."""
        nonlocal H
        best, along = np.full(x.shape, 9.0), np.zeros(x.shape)
        for a, b, p, q in zip(P, P[1:], r, r[1:]):
            d = b - a
            t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / max(d @ d, 1e-12), 0, 1)
            w = np.maximum(p + (q - p) * t, 1e-4)
            e = np.hypot(x - a[0] - t * d[0], y - a[1] - t * d[1])
            f = e / w
            along = np.where(f < best, w, along)
            best = np.minimum(best, f)
        h = along * np.sqrt(np.clip(1 - best ** 2, 0, 1)) * high
        h -= groove * along * np.exp(-(best / .22) ** 2) * (best < 1)
        H = np.maximum(H, h)

    s = np.linspace(-1, 1, 81)
    wave = np.stack([s, .5 + .36 * np.sin((s + 1) * np.pi)], -1)
    stalk(wave, .040 + .012 * np.cos(s * np.pi * 7) ** 8, 1.5)
    stems += list(wave)

    def flower(c, size):
        for ring, many, wide in ((.075, 8, .034), (.042, 5, .026)):
            for e in range(many):
                f = e * 2 * np.pi / many + ring * 20
                k = np.linspace(0, 1, 5)
                stalk(c + size * ring * (.35 + 1.0 * k[:, None]) * np.array([np.cos(f), np.sin(f)]), size * wide * np.sin(.5 + 2.1 * k), 2.0, .5)
        stalk(np.array([c, c + (.001, 0)]), np.array([.026, .026]) * size, 3.2)

    for i, up in ((0, 1), (1, -1)):
        c = np.array([-.5 + i, .5 - .02 * up])
        t = np.linspace(0, 1, 60)
        a, r = 1.02 * np.pi + t * 3.3 * np.pi, .345 - .235 * t ** .8
        coil = np.stack([c[0] + r * np.cos(a) * 1.12, c[1] - up * r * np.sin(a)], -1)
        stalk(coil, .040 - .012 * t, 1.6)
        stems += list(coil)
        flower(c, 1.0)
        stems += [c]
    stems = np.array(stems)
    inner = np.minimum(1 - np.abs(x), np.minimum(y, 1 - y))
    for n in range(150):  # the widest gap that is left gets the next leaf, out of the stem nearest to it
        room = ndimage.distance_transform_edt(H < .012) / cells
        room = np.minimum(room, inner + .015)
        i = np.unravel_index(np.argmax(room), room.shape)
        if room[i] < .020:
            break
        p, big = np.array([x[i], y[i]]), room[i]
        near_ = stems[np.argmin(np.hypot(*(stems - p).T))]
        v = p - near_
        L = np.hypot(*v)
        if big > .075:  # room for a smaller scroll with a flower of its own
            t, side = np.linspace(0, 1, 40), 1 if n % 2 else -1
            a, r = np.arctan2(-v[1], -v[0]) + side * t * 2.6 * np.pi, big * (.88 - .50 * t)
            coil = np.concatenate([near_[None], p + r[:, None] * np.stack([np.cos(a), np.sin(a)], -1)])
            stalk(coil, np.linspace(.026, .017, 41), 1.7)
            flower(p, big / .24)
            stems = np.concatenate([stems, coil, p[None]])
            continue
        tip = p + v / max(L, 1e-6) * big * .75
        side = np.array([-v[1], v[0]]) / max(L, 1e-6) * (1 if n % 2 else -1)
        k = np.linspace(0, 1, 9)[:, None]
        bend = near_ + (tip - near_) * k + side * (np.sin(np.pi * k) * .30 * L + k ** 2 * big * .35)
        bend = np.clip(bend, (-.985, .015), (.985, .985))
        stalk(bend, np.maximum(big * 1.02, .017) * np.interp(k[:, 0], [0, .25, .62, .85, 1], [.30, .55, 1.0, .72, .12]), 1.7, .55)
        for e in (-1, 1):  # two small lobes at its root, so that its edge is cut
            b = bend[5] + (bend[7] - bend[4]) * .2
            stalk(np.array([bend[3], b + e * np.array([-(tip - near_)[1], (tip - near_)[0]]) / max(L, 1e-6) * big * .95]), np.array([big * .45, big * .22]), 1.5, .3)
        stems = np.concatenate([stems, bend[2:7]])
    H *= np.clip(inner / .012, 0, 1)
    H = np.minimum(H, .115 + .25 * np.maximum(H - .115, 0))
    H = ndimage.gaussian_filter(H, .6)
    air = sum(w * np.clip(1 - (ndimage.gaussian_filter(H, r * cells) - H) / r * 2.2, 0, 1) for r, w in ((.02, .5), (.06, .5)))
    air = np.clip((air - .35) / .65, 0, 1) * (1 - .55 * np.exp(-H / .012))
    k = np.arange(H.size).reshape(H.shape)
    a, b, c, d = (q.ravel() for q in (k[:-1, :-1], k[1:, :-1], k[1:, 1:], k[:-1, 1:]))
    v, t = np.stack([x, y, H], -1).reshape(-1, 3), np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    g = np.stack(np.gradient(H, 1 / cells), -1)
    out = []
    for most in (near, far):
        p, f = fast_simplification.simplify(v.astype(np.float32), t.astype(np.int32), target_count=most, agg=5)
        c = np.stack([(p[:, 0] + 1) * cells, p[:, 1] * cells])
        q = lambda A: ndimage.map_coordinates(A, c, order=1, mode="nearest")
        n = np.stack([-q(g[..., 0]), -q(g[..., 1]), np.ones(len(p))], -1)
        out.append((p, n / np.linalg.norm(n, axis=1, keepdims=True), q(air), f))
    return out


def man(P, seed=0):
    """Somebody of the last three centuries in a long coat and trousers, one hand at the lapel, the other by the side with a roll of paper. One high, looking along +z."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    up = lambda t, v: np.interp(y, t, v)
    a = np.arctan2(x, z)
    d = np.full(x.shape, 9.0, np.float32)
    for s, fz, kz in ((-1, .045, .035), (1, -.012, .004)):  # one foot forward
        hip, knee, foot = (s * .045, .50, 0), (s * .054, .28, kz), (s * .058, .05, fz)
        d = blend(d, limb(P, hip, knee, .056, .041) - .003 * ridge(y * 60 + s * x * 40), .015)
        d = blend(d, limb(P, knee, foot, .041, .034) - .004 * ridge(y * 75 + x * 50), .012)
        d = blend(d, np.maximum(egg(P, (s * .064, .020, fz + .035), (.030, .030, .068)), -y + .003), .012)
    rx = up([.26, .40, .50, .58, .66, .74, .80, .83, .86], [.120, .110, .098, .086, .098, .112, .104, .058, .036])
    rz = up([.26, .40, .50, .58, .66, .74, .80, .83, .86], [.094, .086, .078, .066, .074, .076, .062, .046, .036])
    body = np.sqrt((x / rx) ** 2 + ((z + .004) / rz) ** 2)
    coat = (body - 1) * np.minimum(rx, rz) * .92 - up([.26, .50, .60, .62], [.010, .006, .002, 0]) * ridge(a * 5 + y * 3 + seed, .8)
    coat = np.maximum(np.maximum(coat, .27 - y), y - .85)
    open_ = np.where(z > .02, np.abs(x + .004) - up([.26, .54, .60, .80], [.052, .012, .006, .040]), 9)  # it falls open below the waist and over the shirt
    shell = np.maximum(coat, -(coat + .014))
    shell = np.maximum(shell, -open_ * .8)
    vest = np.maximum((body - .93) * np.minimum(rx, rz) * .92, np.maximum(.46 - y, y - .85))
    d = blend(d, vest, .006)
    d = blend(d, shell, .004)
    for s in (-1, 1):  # the lapels
        d = blend(d, limb(P, (s * .046, .80, .050), (s * .012, .61, .074), .016, .008), .006)
    for s, elbow, hand in ((-1, (-.158, .635, .006), (-.055, .700, .100)), (1, (.150, .630, -.018), (.150, .480, .040))):
        fold = .004 * ridge(np.linalg.norm(P - np.array(elbow), axis=-1) * 85)
        d = blend(d, limb(P, (s * .100, .775, -.004), elbow, .043, .033) - fold, .016)
        d = blend(d, limb(P, elbow, hand, .033, .025) - fold, .010)
        d = blend(d, egg(P, np.array(hand) + (np.array(hand) - np.array(elbow)) * .16, (.017, .022, .017)), .007)
    d = np.minimum(d, limb(P, (.150, .455, -.03), (.150, .455, .10), .013, .013))
    d = blend(d, limb(P, (0, .80, -.004), (0, .89, .010), .036, .030), .014)
    d = blend(d, np.maximum(np.abs(y - .845) - .014, np.abs(np.hypot(x, z - .002) - .040) - .008), .006)  # a collar
    H = P - np.array([0, .925, .016])
    head = blend(egg(H, (0, .008, 0), (.045, .060, .054)), egg(H, (0, -.030, .018), (.032, .034, .036)), .020)
    head = blend(head, limb(H, (0, .012, .050), (0, -.010, .063), .0055, .0095), .008)
    for e in (-1, 1):
        head = cut(head, egg(H, (e * .0175, .010, .056), (.0125, .0085, .011)), .007)
        head = blend(head, egg(H, (e * .046, -.004, -.002), (.007, .015, .010)), .005)
    head = blend(head, limb(H, (-.024, .021, .046), (.024, .021, .046), .006, .006), .007)
    hair = egg(H, (0, .014, -.012), (.051, .060, .054)) - .004 * ridge(np.arctan2(H[..., 0], H[..., 2]) * 8 + H[..., 1] * 50)
    head = blend(head, np.maximum(hair, H[..., 2] - .026), .006)
    return blend(d, head, .010)


def _four(P, legs, thick):
    """The four legs of a beast, each through its joints from the body down to a foot."""
    d = np.full(P.shape[:-1], 9.0, np.float32)
    for joints in legs:
        k = np.linspace(0, len(thick) - 1, len(joints))
        r = np.interp(k, np.arange(len(thick)), thick)
        leg = limb(P, joints[0], joints[1], r[0], r[1])
        for i in range(1, len(joints) - 1):
            leg = blend(leg, limb(P, joints[i], joints[i + 1], r[i], r[i + 1]), .010)
        d = np.minimum(d, leg)
    return d


def rider(P):
    """A man in a cloak on a walking horse. One high from its hooves to the crown of the rider's head, looking along +z."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    trunk = blend(egg(P, (0, .470, -.13), (.105, .112, .150)), egg(P, (0, .470, .10), (.098, .118, .135)), .10)
    trunk = blend(trunk, egg(P, (0, .455, -.01), (.105, .105, .20)), .06)
    d = blend(trunk, limb(P, (0, .520, .17), (0, .720, .300), .078, .050), .06)  # an arched neck
    d = blend(d, limb(P, (0, .735, .300), (0, .620, .415), .047, .030), .022)  # and a head drawn in
    d = blend(d, egg(P, (0, .607, .425), (.026, .026, .026)), .015)
    d = blend(d, egg(P, (0, .700, .325), (.036, .046, .045)), .02)
    for s in (-1, 1):
        d = blend(d, limb(P, (s * .022, .765, .290), (s * .026, .812, .292), .012, .004), .006)
        d = cut(d, egg(P, (s * .042, .722, .345), (.010, .008, .010)), .006)
    mane = np.maximum(limb(P, (0, .580, .115), (0, .775, .262), .034, .024), np.abs(x) - .022) - .006 * ridge((y - z) * 90)
    d = blend(d, mane, .010)
    d = blend(d, _four(P, [[(.056, .42, -.17), (.060, .27, -.125), (.060, .175, -.235), (.060, .045, -.215), (.060, .015, -.195)], [(-.056, .42, -.15), (-.060, .28, -.075), (-.060, .175, -.150), (-.060, .045, -.105), (-.060, .015, -.085)],
                           [(.054, .42, .15), (.056, .245, .160), (.056, .125, .155), (.056, .045, .150), (.056, .015, .165)], [(-.054, .42, .16), (-.056, .315, .270), (-.056, .205, .235), (-.056, .130, .215), (-.056, .100, .235)]], [.066, .037, .023, .017, .027]), .022)
    tail = limb(P, (0, .530, -.265), (0, .400, -.340), .026, .036)
    d = blend(d, blend(tail, limb(P, (0, .400, -.340), (0, .170, -.330), .036, .010), .02) - .006 * ridge(x * 130 + y * 14), .016)
    d = blend(d, np.maximum(np.abs(trunk) - .010, np.maximum(np.abs(z + .02) - .095, .47 - y)), .006)  # a cloth under the saddle
    # who rides
    for s in (-1, 1):
        d = blend(d, limb(P, (s * .050, .600, -.030), (s * .128, .500, .070), .044, .034), .016)
        d = blend(d, limb(P, (s * .128, .500, .070), (s * .124, .345, .040), .032, .022), .010)
        d = blend(d, egg(P, (s * .124, .322, .066), (.018, .015, .042)), .010)
    chest = blend(egg(P, (0, .640, -.030), (.078, .110, .064)), egg(P, (0, .745, -.022), (.096, .080, .062)), .05)
    chest = blend(chest, limb(P, (-.070, .800, -.022), (.070, .800, -.022), .036, .036), .04) - .004 * ridge(y * 70 + x * 40)
    d = blend(d, chest, .02)
    for s, elbow, hand in ((1, (.118, .690, -.010), (.050, .625, .085)), (-1, (-.128, .705, .000), (-.120, .700, .115))):
        d = blend(d, limb(P, (s * .092, .795, -.022), elbow, .038, .030), .012)
        d = blend(d, limb(P, elbow, hand, .029, .019), .008)
        d = blend(d, egg(P, hand, (.018, .016, .018)), .006)
    d = np.minimum(d, limb(P, (-.120, .690, .105), (-.120, .720, .185), .007, .007))
    cape = np.maximum(limb(P, (0, .770, -.045), (0, .500, -.150), .092, .140) - .012 * ridge(x * 62 + 1), z + .036)
    d = blend(d, np.maximum(cape, y - .815), .012)
    d = blend(d, limb(P, (0, .800, -.020), (0, .880, -.012), .038, .032), .014)
    H = (P - np.array([0, .918, -.006])) / .96
    head = blend(egg(H, (0, .008, 0), (.045, .060, .054)), egg(H, (0, -.030, .018), (.032, .034, .036)), .020)
    head = blend(head, limb(H, (0, .012, .050), (0, -.010, .063), .0055, .0095), .008)
    head = blend(head, np.maximum(egg(H, (0, .016, -.012), (.053, .064, .056)) - .004 * ridge(H[..., 0] * 120), H[..., 2] - .026), .006) * .96
    return blend(d, head, .008)


def dog(P):
    """A dog that sits and waits, one high to the tips of its ears."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    d = blend(egg(P, (0, .235, -.150), (.170, .200, .190)), limb(P, (0, .270, -.080), (0, .560, .070), .160, .135), .10)
    d = blend(d, egg(P, (0, .480, .105), (.130, .160, .110)), .06)  # its chest
    for s in (-1, 1):
        d = blend(d, limb(P, (s * .085, .460, .100), (s * .080, .060, .150), .060, .040), .03)
        d = blend(d, egg(P, (s * .080, .030, .185), (.048, .036, .066)), .02)
        d = blend(d, egg(P, (s * .150, .170, -.075), (.070, .140, .150)), .03)
        d = blend(d, egg(P, (s * .165, .034, .040), (.045, .036, .100)), .02)
    d = blend(d, limb(P, (0, .590, .060), (0, .740, .100), .115, .100), .05)
    head = blend(egg(P, (0, .800, .110), (.115, .105, .115)), limb(P, (0, .775, .180), (0, .755, .290), .058, .040), .05)
    head = blend(head, egg(P, (0, .775, .325), (.022, .018, .018)), .012)
    for s in (-1, 1):
        ear = limb(P, (s * .070, .865, .085), (s * .088, .975, .090), .042, .010)
        head = blend(head, cut(ear, egg(P, (s * .084, .915, .125), (.022, .040, .024)), .010), .02)
        head = cut(head, egg(P, (s * .046, .822, .208), (.016, .011, .016)), .010)
    d = blend(d, head, .04)
    t = np.linspace(0, 1.45 * np.pi, 9)  # its tail curls over its back
    q = [(.030 + .02 * k, .215 + .090 * np.sin(u), -.320 - .080 * np.cos(u) + .05) for k, u in enumerate(t)]
    for a, b in zip(q, q[1:]):
        d = blend(d, limb(P, a, b, .040, .038), .02)
    return d - .0045 * ridge((y * 34 + 9 * np.abs(x)) + 1.6 * np.sin(z * 30), .8) * np.clip((.75 - y) * 6, 0, 1)


def lion(P):
    """A lion at rest with its head up, its paws before it. One high to the top of its mane."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    d = blend(egg(P, (0, .300, -.62), (.270, .290, .330)), limb(P, (0, .330, -.50), (0, .400, .16), .240, .250), .14)
    for s in (-1, 1):
        d = blend(d, egg(P, (s * .235, .230, -.62), (.115, .220, .270)), .05)  # haunches
        d = blend(d, limb(P, (s * .270, .070, -.52), (s * .285, .060, -.26), .062, .068), .03)
        d = blend(d, limb(P, (s * .180, .330, .15), (s * .185, .080, .23), .105, .078), .05)
        d = blend(d, limb(P, (s * .185, .072, .20), (s * .180, .064, .66), .074, .064), .03)
        paw = egg(P, (s * .180, .062, .72), (.082, .062, .098))
        for k in (-1, 0, 1):
            paw = cut(paw, limb(P, (s * .180 + k * .028 + .014, .10, .78), (s * .180 + k * .028 + .014, .0, .83), .006, .006), .010)
        d = blend(d, paw, .02)
    a = np.arctan2(x, y - .68)
    mane = blend(egg(P, (0, .650, .220), (.300, .345, .240)), egg(P, (0, .420, .270), (.225, .270, .180)), .08)
    r = np.hypot(x, y - .68)
    mane -= .030 * ridge(a * 7 + 2.2 * np.sin(r * 16) + z * 7, .8) + .014 * ridge(a * 15 + r * 34 + z * 12, .8)
    d = blend(d, mane, .03)
    head = blend(egg(P, (0, .745, .390), (.150, .160, .150)), slab(P, (0, .690, .520), (.078, .070, .080), soft=.045), .05)
    head = blend(head, limb(P, (0, .820, .500), (0, .735, .600), .034, .042), .03)
    head = blend(head, egg(P, (0, .722, .612), (.046, .026, .022)), .012)
    head = cut(head, limb(P, (-.052, .668, .595), (.052, .668, .595), .010, .010), .012)
    head = blend(head, egg(P, (0, .618, .545), (.052, .042, .046)), .02)
    for s in (-1, 1):
        head = cut(head, egg(P, (s * .066, .796, .522), (.027, .017, .024)), .014)
        head = blend(head, limb(P, (s * .030, .836, .515), (s * .098, .826, .490), .015, .012), .012)
        head = blend(head, egg(P, (s * .150, .880, .330), (.046, .050, .030)), .02)
    d = blend(d, head, .025)
    d = blend(d, blend(limb(P, (.10, .20, -.92), (.33, .055, -.72), .040, .034), limb(P, (.33, .055, -.72), (.39, .050, -.38), .034, .040), .02), .02)
    return np.maximum(d, -y + .002)


def merlion(P):
    """The beast of Singapore's bay: a lion's head with a mane in three tiers like cloth, on the scaly body of a fish that stands on its tail. One high from the
    foot of the tail to the crown, its mouth open and wide enough for a jet of water. Proportions read off open photos of the one in Merlion Park."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    a = np.arctan2(x, z)  # nought in front, half a turn at the back
    back = np.abs(a) / np.pi
    at = lambda Y, V: np.interp(y, Y, V)

    def column(rx, rz, cz, grow=0.0):
        """How far outside an upright oval pillar whose half axes change with the height."""
        q = np.hypot(x / (rx + grow), (z - cz) / (rz + grow))
        return (q - 1) * np.minimum(rx, rz)

    # the body, and rows of scales that hang over one another, each lifted at its round lower edge
    rx, rz, cz = at((0, .06, .2, .45, .7), (.092, .110, .122, .136, .136)), at((0, .06, .2, .45, .7), (.100, .118, .127, .140, .140)), at((0, .2, .45), (.0, -.012, -.010))
    d = np.maximum(column(rx, rz, cz), y - .76)

    def shingled(u, v, wide, tall):
        out, done = np.zeros_like(u), np.zeros(u.shape, bool)
        for j in (2, 1, 0):  # the row above lies on top
            r = np.floor(v / tall) + j
            du = (u / wide + .5 * (r % 2)) % 1 - .5
            tip = r * tall - .62 * tall * np.sqrt(np.clip(1 - (du / .5) ** 2, 0, 1))
            on = (v >= tip) & ~done
            out = np.where(on, np.clip(1 - (v - tip) / (1.5 * tall), 0, 1) * (1 - .55 * (du / .5) ** 2), out)
            done |= on
        return out

    many = 17
    scale = shingled(a / (2 * np.pi) * many * .052, y, .052, .036)
    front = np.clip((.34 - back) / .06, 0, 1) * np.clip((y - .16) / .04, 0, 1)  # the belly has none
    d = d - .017 * scale * np.clip((.60 - y) / .03, 0, 1) * (1 - front)
    for k in (-2, -1, 0, 1, 2):  # long folds down the belly
        d = np.where(front > 0, blend(d, limb(P, (k * .034, .24, .118), (k * .030, .50, .150), .012, .017), .010), d)
    # the tail comes round to the front and curls up, open in the middle
    tail = np.full_like(d, 9.0)
    way = [(0, .040, .070), (0, .034, .150), (0, .085, .215), (0, .165, .225), (0, .225, .195), (0, .255, .150)]
    for i, (p, q) in enumerate(zip(way, way[1:])):
        tail = np.minimum(tail, limb(P, p, q, .070 - .006 * i, .064 - .006 * i))
    curl = np.arctan2(y - .13, z - .12)
    tail = tail - .010 * shingled(x + .5, curl * .10 + 1, .040, .034)
    d = blend(d, tail, .012)
    d = cut(d, limb(P, (-.2, .140, .128), (.2, .140, .128), .026, .026), .012)
    for s in (-1, 1):  # fins fanned over the hip
        for k in range(4):
            t = .5 + k * .28
            d = blend(d, limb(P, (s * .108, .17, .075), (s * (.120 + .004 * k), .17 + .150 * np.sin(t + .4), .085 - .125 * np.cos(t + .2) * .7), .010, .013), .012)

    # the mane: three tiers, each a hanging cloth with a zigzag hem that stands out from what is under it
    strands = ridge(a * 7.5 + 1.3 * np.sin(y * 8 + np.abs(a) * 1.4), .8)
    hem = np.abs(((a - np.pi) / (np.pi / 4.6)) % 1 - .5) * 2  # 0 to 1 and back over every lock
    for low, grow, rag, over in ((.375, .006, .038, .66), (.560, .016, .034, .80), (.735, .028, .040, 1.02)):
        foot = low + rag * hem + np.clip(.50 - back, 0, 1) * .16 * (low > .4)
        fall = np.clip(1 - (y - foot) / .17, 0, 1)
        round_ = np.clip(1 - (np.clip(y - .80, 0, None) / .205) ** 2.5, .001, 1) ** .45
        mx, mz = at((.35, .6, .8), (.148, .150, .154)) * round_, at((.35, .6, .8), (.150, .150, .152)) * round_
        c = column(mx, mz, at((.4, .8), (-.012, -.020)), (grow + .022 * fall ** 1.6) * round_) + .0075 * (1 - strands) + .006 * (1 - np.clip(hem * 5, 0, 1))
        c = np.maximum(np.maximum(c, foot - y), y - over)
        c = np.maximum(c, (.30 if low > .4 else .24) - back - .10 * np.clip((.62 - y) / .2, 0, 1) - np.abs(x) * 0) if low < .7 else np.maximum(c, np.clip(.30 - (y - .86) * 2.2, 0, .30) - back)
        d = np.minimum(d, c)
    # the bib under the chin, cut to points
    bib = column(at((.4, .7), (.142, .140)), at((.4, .7), (.158, .158)), -.004, .012) + .004 * (1 - ridge(a * 9, .7))
    d = np.minimum(d, np.maximum(np.maximum(bib, .425 + .055 * np.abs((a / .52) % 1 - .5) * 2 - y), np.maximum(y - .74, back - .33)))
    for s in (-1, 1):  # two fins that turn up before the chest
        d = blend(d, limb(P, (s * .062, .475, .135), (s * .078, .560, .190), .034, .026), .02)
        d = blend(d, limb(P, (s * .078, .560, .190), (s * .072, .600, .182), .026, .018), .01)

    # the head
    head = blend(egg(P, (0, .850, .045), (.150, .130, .140)), slab(P, (0, .800, .165), (.082, .048, .070), soft=.042), .05)
    head = blend(head, limb(P, (0, .905, .130), (0, .838, .225), .040, .034), .035)  # the ridge of the nose
    head = blend(head, slab(P, (0, .826, .240), (.046, .020, .016), soft=.018), .014)
    for s in (-1, 1):
        head = blend(head, egg(P, (s * .044, .782, .218), (.050, .036, .040)), .014)  # lips
        head = blend(head, egg(P, (s * .108, .800, .090), (.052, .062, .070)), .03)  # cheeks
        head = blend(head, limb(P, (s * .024, .905, .158), (s * .104, .908, .118), .019, .016), .014)  # brows
        head = cut(head, egg(P, (s * .070, .877, .158), (.030, .017, .022)), .010)
        head = blend(head, egg(P, (s * .068, .876, .142), (.019, .015, .016)), .004)
        head = cut(head, egg(P, (s * .022, .822, .262), (.011, .009, .014)), .006)
        for k in range(3):  # whiskers
            head = blend(head, limb(P, (s * .088, .806 - .017 * k, .196), (s * .124, .812 - .020 * k, .120), .0045, .004), .005)
        ear = cut(egg(P, (s * .124, .930, .030), (.030, .042, .022)), egg(P, (s * .127, .926, .052), (.018, .028, .018)), .008)
        head = blend(head, ear, .015)
    jaw = blend(slab(P, (0, .684, .140), (.070, .030, .072), soft=.034), limb(P, (-.10, .74, .04), (.10, .74, .04), .05, .05), .04)
    jaw = blend(jaw, limb(P, (0, .690, .120), (0, .600, .100), .060, .050), .05)  # the chin runs down into the bib
    head = blend(head, jaw, .012)
    mouth = np.maximum(slab(P, (0, .740, .180), (.064, .024, .110), soft=.014), .06 - z)
    head = cut(head, mouth, .010)
    for s in (-1, 1):
        head = blend(head, limb(P, (s * .040, .768, .205), (s * .040, .742, .208), .009, .004), .004)
        head = blend(head, limb(P, (s * .038, .708, .180), (s * .038, .730, .184), .008, .004), .004)
    d = blend(d, head, .010)
    return np.maximum(np.maximum(d, -y + .002), y - 1)


def daylight(p, n, solid, reach=1.1, rays=48):
    """How much of the day reaches each point, 0 to 1: the share of ways out, the squarer the more, that meet no stone within reach."""
    k = np.arange(rays) + .5
    z, f = np.sqrt(1 - k / rays), k * 2.399963
    D = np.stack([np.sqrt(1 - z * z) * np.cos(f), np.sqrt(1 - z * z) * np.sin(f), z], -1)
    A, e1, e2 = solid[:, 0], solid[:, 1] - solid[:, 0], solid[:, 2] - solid[:, 0]
    out = np.empty(len(p))
    for i, (o, w) in enumerate(zip(p + n * .012, n)):
        t = np.cross(w, (1, 0, 0) if abs(w[0]) < .7 else (0, 1, 0))
        t /= np.linalg.norm(t)
        d = D @ np.stack([t, np.cross(w, t), w])
        close = np.linalg.norm(A - o, axis=1) < reach + .3
        a, q1, q2 = A[close], e1[close], e2[close]
        h = np.cross(d[:, None], q2[None])
        det = (h * q1).sum(-1)
        det = np.where(np.abs(det) < 1e-9, 1e-9, det)
        s = o - a
        u = (h * s).sum(-1) / det
        q = np.cross(s, q1)
        v = d @ q.T / det
        far = (q * q2).sum(-1) / det
        out[i] = 1 - ((u >= 0) & (v >= 0) & (u + v <= 1) & (far > 1e-3) & (far < reach)).any(1).mean()
    return out


def leaned(P, foot, tip, tall, turn=0.):
    """The points as a figure `tall` high sees them that stands at foot, leaning by tip to its left and turned about itself."""
    q = P - np.array(foot, float)
    s, k = np.sin(tip), np.cos(tip)
    q = np.stack([q[..., 0] * k - q[..., 1] * s, q[..., 0] * s + q[..., 1] * k, q[..., 2]], -1)
    s, k = np.sin(turn), np.cos(turn)
    return np.stack([q[..., 0] * k - q[..., 2] * s, q[..., 1], q[..., 0] * s + q[..., 2] * k], -1) / tall


def tiara(P, c, k):
    """A tall crown k high: a cap shaped like an egg, round it three coronets with leaves standing up from them, and on top a small ball."""
    q = (P - np.array(c, float)) / k
    r, a, y = np.hypot(q[..., 0], q[..., 2]), np.arctan2(q[..., 0], q[..., 2]), q[..., 1]
    cap = lambda v: np.interp(v, [0, .12, .30, .48, .64, .78, .86, .90], [.27, .30, .315, .295, .245, .165, .09, .03])
    d = np.maximum((r - cap(y)) * .8, np.maximum(-y, y - .90))
    for v in (.03, .27, .51):
        w = cap(v) + .028
        d = np.minimum(d, np.hypot(r - w, y - v) - .028)
        leaf = .10 * np.clip(np.cos(a * 8 + v * 9), 0, 1) ** .6  # the leaves on it
        d = np.minimum(d, np.maximum(np.abs(r - w - .010) - .020, np.maximum(v - y, y - v - .035 - leaf)) * .7)
    return np.minimum(d, np.linalg.norm(q - (0, .945, 0), axis=-1) - .055) * k


def keys(P, c, k):
    """Two keys crossed, k long, their bits up."""
    d = np.full(P.shape[:-1], 9.)
    for s in (-1, 1):
        a, b = np.array(c) + (-s * .36 * k, -.36 * k, 0), np.array(c) + (s * .36 * k, .36 * k, 0)
        d = np.minimum(d, limb(P, a, b, .030 * k, .030 * k))
        q = P - (a - (s * .06 * k, .06 * k, 0))
        d = np.minimum(d, np.hypot(np.hypot(q[..., 0], q[..., 1]) - .09 * k, q[..., 2]) - .028 * k)
        for v in (-.032, .032):  # the bit, with its slot
            d = np.minimum(d, slab(P, b + (-s * .055 * k, .03 * k + v * k, 0), (.058 * k, .022 * k, .022 * k)))
    return d


def swag(P, a, b, sag, r):
    """A rope of leaves and fruit hung between two points."""
    a, b = np.array(a, float), np.array(b, float)
    t = np.clip((P[..., 0] - a[0]) / (b[0] - a[0]), 0, 1)
    c = a + (b - a) * t[..., None] - np.stack([0 * t, 4 * sag * t * (1 - t), 0 * t], -1)
    thick = r * (.55 + .9 * np.sin(np.pi * t))
    return (np.linalg.norm(P - c, axis=-1) - thick - r * .28 * np.cos(P[..., 0] / r * 3.1) * np.cos(P[..., 1] / r * 3.3 + 1)) * .75


def wing(P, root, tip, wide, rows=3):
    """A feathered wing, from the shoulder over the wrist to its tip; `wide` how long its feathers are. They lie in rows, each over the next, and spread like a fan:
    short ones close to the bone, long ones at the edge, each with its own round end."""
    root, tip = np.array(root, float), np.array(tip, float)
    span = np.linalg.norm(tip - root)
    along = (tip - root) / span
    down = np.array([along[1], -along[0], 0.0])
    if down[1] > 0:
        down = -down
    q = P - root
    t, g = (q * along).sum(-1) / span, (q * down).sum(-1)
    arch = .16 * span * np.sin(np.pi * np.clip(t, 0, 1) ** .8)  # the bone bows upward
    z = q[..., 2] - (tip[2] - root[2]) * np.clip(t, 0, 1)
    d = np.full(P.shape[:-1], 9.0)
    for r in range(rows):
        k = (r + 1) / rows
        long = wide * k * (.55 + .60 * np.clip(t, 0, 1))
        e = g + arch
        fan = t - .55 * np.clip(e, 0, None) / span * (.4 + np.clip(t, 0, 1))  # they splay toward the tip
        many = 7 + 2 * r
        w = np.abs((fan * many) % 1 - .5) * 2  # nought on the quill, one between two feathers
        end = long * (1 - .20 * w ** 2) - e
        body = np.abs(z - .012 * (rows - r)) - (.013 - .009 * w ** 2)
        d = np.minimum(d, np.maximum(np.maximum(body, -end), np.maximum(-e - .004, np.maximum(-fan, fan - 1)) * span * .7))
    bone = np.linspace(0, 1, 7)
    b = root + (tip - root) * bone[:, None] - down * (.16 * span * np.sin(np.pi * bone ** .8))[:, None]
    for i in range(6):
        d = np.minimum(d, limb(P, b[i], b[i + 1], .026 - .012 * bone[i], .026 - .012 * bone[i + 1]))
    return d * .7


def dial(P):
    """What frames a clock on a great roof: a moulded ring on a plinth, an angel sitting against it on either side with its wings half folded, garlands
    climbing its shoulders, and high over it all a crown on crossed keys. One high, and half as wide again."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    m = .345  # the middle of the ring
    d = slab(P, (0, .035, 0), (.74, .035, .13), soft=.01)
    d = np.minimum(d, slab(P, (0, .085, 0), (.60, .022, .115), soft=.008))
    q, t = np.hypot(x, y - m), np.arctan2(x, y - m)
    d = np.minimum(d, np.maximum(np.maximum(q - .215, np.abs(z) - .070), -y))
    d = np.minimum(d, np.hypot(q - .235, z - .060) - .028)
    d = np.minimum(d, np.hypot(q - .196, z - .072) - .011)
    d = np.minimum(d, slab(P, (0, .15, 0), (.27, .07, .080), soft=.02))
    for s in (-1, 1):
        # leaves and fruit up the shoulders of the ring, a scroll at their foot and another where they meet the crown
        lump = .020 * np.cos(t * 30) * np.cos(z * 55 + s) + .012 * np.cos(q * 80 + t * 9)
        d = np.minimum(d, np.maximum(np.hypot((q - .292) * .9, z - .01) - .046 - lump, np.abs(np.abs(t) - .85) * .30 - .20) * .75)
        for cx, cy, r in ((.125, .640, .058), (.36, .150, .080)):
            w, a = np.hypot(x - s * cx, y - cy), np.arctan2(y - cy, s * (x - s * cx))
            d = np.minimum(d, np.maximum(w - r + .012 * ridge(w * 70 + a, 1.2), np.abs(z) - .070))
        # the angel: hips on the plinth, back to the ring, knees outward, an arm along the clock, the other on its knee
        hip, neck = (s * .420, .190, .085), (s * .352, .425, .085)
        body = blend(limb(P, hip, (s * .385, .310, .090), .060, .048), limb(P, (s * .385, .310, .090), neck, .052, .038), .03)
        body = blend(body, limb(P, (s * .300, .405, .095), (s * .410, .400, .095), .025, .025), .02)
        folds = .009 * ridge(x * 62 * s + y * 40)
        for foot, knee, r in (((s * .665, .095, .115), (s * .560, .240, .140), .044), ((s * .540, .090, .170), (s * .480, .250, .185), .040)):
            body = blend(body, limb(P, hip, knee, .056, r), .03)
            body = blend(body, limb(P, knee, foot, r, .024), .015)
            body = np.minimum(body, limb(P, foot, np.array(foot) + (s * .035, -.012, .012), .020, .012))
        body = blend(body, limb(P, (s * .470, .195, .100), (s * .560, .105, .085), .050, .056), .02) - folds
        for a, e, h in (((s * .305, .400, .100), (s * .222, .425, .125), (s * .170, .535, .110)), ((s * .405, .395, .100), (s * .480, .335, .150), (s * .520, .275, .195))):
            body = np.minimum(body, blend(limb(P, a, e, .025, .020), limb(P, e, h, .020, .013), .01))
        body = blend(body, limb(P, neck, (s * .360, .470, .092), .021, .019), .01)
        body = np.minimum(body, egg(P, (s * .366, .506, .100), (.031, .041, .036)))
        body = np.minimum(body, egg(P, (s * .362, .518, .088), (.040, .040, .040)) - .005 * np.cos(x * 210) * np.cos(y * 170))
        d = np.minimum(d, body)
        # wings half folded: they come out of its back at the shoulder, droop behind it and run into the scroll, so that ring, angel and scroll are one heap of stone
        d = blend(d, wing(P, (s * .385, .420, .020), (s * .720, .500, -.010), .19), .006)
        d = blend(d, wing(P, (s * .350, .440, .000), (s * .530, .600, -.035), .13, 2), .006)
        # cloth that has slipped off its lap, and cloud under it, where else one would see through
        d = blend(d, limb(P, (s * .330, .150, .010), (s * .640, .105, .000), .070, .045) - .016 * ridge(x * 40 * s + y * 30), .01)
        d = blend(d, limb(P, (s * .300, .330, .010), (s * .420, .270, .010), .060, .070), .03)
    # the crest: a scrolled shield with the crossed keys behind it and the crown on top, garlands hanging to the ring
    d = np.minimum(d, keys(P, (0, .72, .035), .50))
    d = np.minimum(d, slab(P, (0, .655, 0), (.12, .030, .062), soft=.01))
    e = np.hypot(x / .085, (y - .715) / .070)
    d = np.minimum(d, np.maximum((e - 1) * .07, np.abs(z - .02) - .055))
    for s in (-1, 1):
        d = np.minimum(d, swag(P, (0, .665, .06), (s * .20, .600, .05), .03, .022) if s > 0 else swag(P, (-.20, .600, .05), (0, .665, .06), .03, .022))
    return np.minimum(d, tiara(P, (0, .735, .01), .265))


def shield(P):
    """A coat of arms: a bulging oval in a frame of scrolls, keys behind it, a crown over it, garlands to both sides. One high."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    e = np.hypot(x / .22, (y - .38) / .30)
    d = np.maximum((e - 1) * .22, np.abs(z - .05 * np.clip(1 - e, 0, 1)) - .045)
    d = d - .016 * np.clip(1.3 - 1.6 * e, 0, 1) * np.clip(np.cos(x * 34) * np.cos((y - .38) * 27 + 1.2 * np.cos(x * 30)) * 2.2, -1, 1)  # what it bears, worn past telling
    d = np.minimum(d, np.hypot((e - 1.08) * .22, z - .02) - .032 - .012 * np.cos(np.arctan2(x, y - .38) * 10))
    for s in (-1, 1):
        for cx, cy, r in ((.215, .60, .070), (.235, .14, .060)):
            w = np.hypot(x - s * cx, y - cy)
            d = np.minimum(d, np.maximum(w - r + .012 * ridge(w * 75, 1.2), np.abs(z - .01) - .055))
        d = np.minimum(d, swag(P, (s * .24, .62, .01), (s * .50, .60, .0), .16, .040))
        d = np.minimum(d, limb(P, (s * .50, .60, 0), (s * .50, .34, 0), .036, .018) - .008 * np.cos(y * 90))
    d = np.minimum(d, keys(P, (0, .53, -.03), .92))
    return np.minimum(d, tiara(P, (0, .70, .01), .29))


def net(D, lo, h):
    """The surface where a field crosses nothing, one point to every cell it passes through (surface nets)."""
    s = D < 0
    n = np.array(D.shape) - 1
    corner = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    V = lambda A, c: A[c[0]:n[0] + c[0], c[1]:n[1] + c[1], c[2]:n[2] + c[2]]
    many = sum(V(s, c).astype(np.int8) for c in corner)
    here = (many > 0) & (many < 8)
    at, w = np.zeros((*n, 3), np.float32), np.zeros(n, np.float32)
    for i, a in enumerate(corner):
        for b in corner[i + 1:]:
            if sum(abs(p - q) for p, q in zip(a, b)) != 1:
                continue
            A, B = V(D, a), V(D, b)
            x = V(s, a) != V(s, b)
            t = np.where(x, A / np.where(A == B, 1, A - B), 0)
            for k in range(3):
                at[..., k] += np.where(x, a[k] + (b[k] - a[k]) * t, 0)
            w += x
    index = np.full(n, -1)
    cell = np.argwhere(here)
    index[here] = np.arange(len(cell))
    P = lo + h * (cell + at[here] / w[here][:, None])
    T = []
    for k in range(3):
        u, v = (k + 1) % 3, (k + 2) % 3
        e = [slice(1, -1)] * 3
        e[k] = slice(0, -1)
        a = s[tuple(e)]
        e2 = list(e)
        e2[k] = slice(1, None)
        x = np.argwhere(a != s[tuple(e2)]) + np.array([0 if i == k else 1 for i in range(3)])
        inside = s[tuple(x.T)]
        du, dv = np.eye(3, dtype=int)[u], np.eye(3, dtype=int)[v]
        q = np.stack([index[tuple((x - o).T)] for o in (du + dv, dv, 0 * du, du)], 1)
        q[~inside] = q[~inside][:, ::-1]
        q = q[(q >= 0).all(1)]
        T += [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]
    return P, np.concatenate(T)


def carve(shape, lo, hi, h, reach=1.0, near=NEAR, far=FAR):
    """One solid as (corners, their ways, the daylight they get, triangles), for near and for far. `reach` is its size, 1 for a figure."""
    import fast_simplification
    lo, hi = np.array(lo), np.array(hi)
    ax = [np.arange(a, b, h) for a, b in zip(lo, hi)]
    P = np.stack(np.meshgrid(*ax, indexing="ij"), -1)
    D = shape(P).astype(np.float32)
    part, many = ndimage.label(D < 0)
    if many > 1:  # crumbs
        big = np.argmax(np.bincount(part.ravel())[1:]) + 1
        D = np.where((part > 0) & (part != big), h, D)
    v, t = net(D, lo, h)
    G = np.stack(np.gradient(D, h), -1)
    air = 0  # how much of the day reaches a point: what lies free of stone a little way out, near and further off
    free = (D > 0).astype(np.float32)
    for r, w in ((.014, .40), (.036, .35), (.090, .25)):
        air = air + w * np.clip(ndimage.gaussian_filter(free, r * reach / h) * 1.9 - .10, 0, 1)
    air = np.clip((air - .58) / .30, 0, 1)  # an even face has all of it; a fold is dark
    out = []
    for most in (near, far):
        p, f = fast_simplification.simplify(v.astype(np.float32), t.astype(np.int32), target_count=most, agg=4 if reach == 1 or most == near else 6)
        c = ((p - lo) / h).T
        n = np.stack([ndimage.map_coordinates(G[..., k], c, order=1) for k in range(3)], -1)
        # a corner's way is that of the stone round it, which keeps the folds that the triangles are too few for
        g = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
        m = np.zeros_like(p)
        for k in range(3):
            np.add.at(m, f[:, k], g)
        n, m = (q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9) for q in (n, m))
        if (n * m).sum(1).mean() < 0:
            f, m = f[:, ::-1], -m
        n = n * .6 + m * .4
        out.append((p, n / np.linalg.norm(n, axis=1, keepdims=True), np.clip(ndimage.map_coordinates(air, c, order=1), 0, 1), f))
    return out


def tiny(got: dict, most=320) -> None:
    """The six figures once more with half the triangles, for a cathedral's front, where hundreds of them stand (t0 to t5; gothic.py)."""
    import fast_simplification
    for i in range(len(CAST)):
        p, f = fast_simplification.simplify((got[f"f{i}p"] / 20000).astype(np.float32), got[f"f{i}t"].astype(np.int32), target_count=most)
        near = cKDTree(got[f"f{i}p"] / 20000).query(p, k=3)[1]  # each corner keeps the way and the daylight of the stone round it
        way = (got[f"f{i}n"].astype(float) / 127)[near].mean(1)
        got |= {f"t{i}p": np.round(p * 20000).astype(np.int16), f"t{i}n": np.round(way / np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-6) * 127).astype(np.int8), f"t{i}a": got[f"f{i}a"][near[:, 0]], f"t{i}t": f.astype(got[f"f{i}t"].dtype)}


def main():
    """All of them, or those named: 0 to 5 are figures, c the capital, q a flat column's, v a panel of scrolls, k the clock, s the arms, m a man in a coat, r a rider, d a dog, l a lion, e the Merlion."""
    want = sys.argv[1:]
    got = dict(np.load(OUT)) if want else {}
    jobs = [(str(i), 1, lambda P, who=who: figure(P, **who), (-.30, -.02, -.19), (.24, 1.09, .23), 1 / FINE) for i, who in enumerate(CAST)]
    jobs.append(("k", 1, dial, (-.86, -.02, -.20), (.86, 1.05, .30), 1 / 190, 1, 9500, 2200))
    jobs.append(("s", 1, shield, (-.60, .02, -.14), (.60, 1.05, .20), 1 / 150, 1, 3600, 1100))
    jobs.append(("m", 1, man, (-.24, -.02, -.16), (.24, 1.02, .20), 1 / FINE))
    jobs.append(("r", .5, rider, (-.20, -.02, -.44), (.20, 1.02, .50), 1 / 170, 1, 5200, 1500))
    jobs.append(("d", 1, dog, (-.28, -.02, -.46), (.28, 1.02, .40), 1 / 120, 1, 2000, 700))
    jobs.append(("l", .5, lion, (-.46, -.02, -1.06), (.46, 1.06, .90), 1 / 110, 1, 4200, 1200))
    jobs.append(("e", 1, merlion, (-.27, -.02, -.27), (.27, 1.04, .33), 1 / 270, 1, 22000, 4000))
    solid = None
    for i, scale, *job in [*jobs, ("c", .1), ("q", .1), ("v", 1)]:
        if want and i not in want:
            continue
        if i in "cq":
            cut_, solid = [], None
            for fine in (True, False):
                p, n, t, soot = (capital if i == "c" else flat_capital)(fine)
                solid = p[t] if solid is None else solid
                cut_.append((p, n, np.clip((daylight(p, n, solid) + .03) / .45, 0, 1) ** .7 * (1 - .45 * soot), t))  # soot lies wherever the rain does not get, but the pale stone round it lights every fold
        for size, (p, n, a, f) in zip("nf", cut_ if i in "cq" else scrollwork() if i == "v" else carve(*job)):
            got |= {f"{size}{i}p": np.round(p * 20000 * scale).astype(np.int16), f"{size}{i}n": np.round(n * 127).astype(np.int8), f"{size}{i}a": np.round(a * 255).astype(np.uint8), f"{size}{i}t": f.astype(np.uint16)}
            print(i, size, len(p), len(f))
    tiny(got)
    np.savez_compressed(OUT, **got)
    print(OUT, OUT.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    sys.exit(main())

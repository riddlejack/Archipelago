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


def capital(P):
    """How far each point lies from a leafy capital: a bell with two rows of eight leaves, a scroll under each corner of a hollow-sided slab.
    Measured in radii of the shaft's neck; it stands on y = 0."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    r, a = np.hypot(x, z), np.arctan2(z, x)
    up = lambda t, v: np.interp(y, t, v)
    bell = up([0, .9, 1.7, 2.1, 2.5], [.98, 1.0, 1.10, 1.32, 1.36])
    d = np.maximum((r - bell) * .9, np.maximum(-y, y - 2.18))
    d = np.minimum(d, np.hypot(np.maximum(r - 1.02, 0), y - .06) - .07)  # the ring at its foot
    for foot, head, out, wide, at in ((.10, 1.02, .34, .40, 0.), (.55, 1.62, .42, .37, np.pi / 8)):
        b = (a - at + np.pi / 8) % (np.pi / 4) - np.pi / 8  # from the middle of the nearest leaf
        s = b * np.clip(r, 1, 1.45)
        t = (y - foot) / (head - foot)
        way = bell + .06 + .05 * t + out * np.clip((t - .55) / .45, 0, 1) ** 2.2  # it bends out as it goes up
        half = wide * np.interp(t, [-.1, .15, .5, .8, 1.0], [.92, 1.0, .96, .72, .42]) * (1 - .17 * ridge(t * 11.5, 1.4))  # lobes along its edge
        vein = .045 * ridge((np.abs(s) * 1.0 + t * .55) * 17, .8) + .05 * np.exp(-(s / .045) ** 2)
        leaf = np.maximum(np.abs(r - way) - .035 - vein, np.maximum(np.abs(s) - half, np.maximum(-t, t - 1) * (head - foot)))
        curl = np.linalg.norm(np.stack([(r - way - .015) / 1.0, (y - head + .035) / .95, s / 2.4], -1), axis=-1) - .125 + .02 * ridge(s * 26)  # and rolls over at the tip
        d = np.minimum(d, blend(leaf * .8, curl, .05))
    # scrolls: a stalk rising to each corner, wound up under the slab
    b = (a + np.pi / 2) % (np.pi / 2) - np.pi / 4
    f, s = r * np.cos(b), r * np.sin(b)  # outward to the corner, and across
    ry, rf = y - 1.84, f - 1.86
    w = np.hypot(rf, ry)
    wind = np.arctan2(ry, rf)
    d = np.minimum(d, np.maximum(w - .32, np.abs(s) - .17 + .05 * ridge((w * 9 - wind / np.pi) * np.pi / 2, 1.2)))
    stalk = np.abs(np.hypot(f - .96, (y - 2.16) * .72) - .88) - .10
    d = np.minimum(d, np.maximum(np.maximum(stalk, np.abs(s) - .15), np.maximum(1.05 - y, np.maximum(1.0 - f, f - 1.84))))
    c = (a + np.pi / 4) % (np.pi / 2) - np.pi / 4  # small scrolls meeting in the middle of each side, a flower over them
    f, s = r * np.cos(c), r * np.sin(c)
    w = np.hypot(np.abs(s) - .24, y - 1.84)
    d = np.minimum(d, np.maximum(w - .23 + .03 * ridge(w * 24, 1.2), np.abs(f - 1.30) - .16))
    d = np.minimum(d, np.linalg.norm(np.stack([f - 1.50, y - 2.30, s], -1), axis=-1) - .17 - .03 * np.cos(np.arctan2(y - 2.30, s) * 5))
    # the slab, its sides hollowed, its corners cut off
    q = np.maximum(np.abs(x), np.abs(z))
    n = np.minimum(np.abs(x), np.abs(z))
    side = q - (1.42 + .20 * n ** 2)
    step = np.interp(y, [2.14, 2.24, 2.30, 2.34, 2.5], [-.10, -.02, 0, .06, .07])
    d = np.minimum(d, np.maximum(np.maximum(side - step, (q + n) / 1.4142 - 2.36 - step) * .85, np.maximum(2.14 - y, y - TALL)))
    return d


def leaned(P, foot, tip, tall, turn=0.):
    """The points as a figure `tall` high sees them that stands at foot, leaning by tip to its left and turned about itself."""
    q = P - np.array(foot, float)
    s, k = np.sin(tip), np.cos(tip)
    q = np.stack([q[..., 0] * k - q[..., 1] * s, q[..., 0] * s + q[..., 1] * k, q[..., 2]], -1)
    s, k = np.sin(turn), np.cos(turn)
    return np.stack([q[..., 0] * k - q[..., 2] * s, q[..., 1], q[..., 0] * s + q[..., 2] * k], -1) / tall


def tiara(P, c, k):
    """A tall crown of three rings with a ball on it, k high."""
    q = (P - np.array(c, float)) / k
    r = np.hypot(q[..., 0], q[..., 2])
    y = q[..., 1]
    d = (r - np.interp(y, [0, .35, .7, .92], [.30, .36, .26, .05])) * .8
    for v, w in ((.04, .34), (.32, .39), (.58, .34)):
        d = np.minimum(d, np.hypot(np.maximum(np.abs(r - w), 0), (y - v) * .8) - .045 - .02 * np.cos(np.arctan2(q[..., 0], q[..., 2]) * 8))
    d = np.maximum(d, np.maximum(-y, y - .92))
    return np.minimum(d, np.linalg.norm(q - (0, .97, 0), axis=-1) - .07) * k


def keys(P, c, k):
    """Two keys crossed, k long, their bits up."""
    d = np.full(P.shape[:-1], 9.)
    for s in (-1, 1):
        a, b = np.array(c) + (-s * .36 * k, -.36 * k, 0), np.array(c) + (s * .36 * k, .36 * k, 0)
        d = np.minimum(d, limb(P, a, b, .030 * k, .030 * k))
        q = P - (a - (s * .06 * k, .06 * k, 0))
        d = np.minimum(d, np.hypot(np.hypot(q[..., 0], q[..., 1]) - .09 * k, q[..., 2]) - .028 * k)
        d = np.minimum(d, slab(P, b + (-s * .07 * k, .05 * k, 0), (.075 * k, .055 * k, .02 * k)))
    return d


def swag(P, a, b, sag, r):
    """A rope of leaves and fruit hung between two points."""
    a, b = np.array(a, float), np.array(b, float)
    t = np.clip((P[..., 0] - a[0]) / (b[0] - a[0]), 0, 1)
    c = a + (b - a) * t[..., None] - np.stack([0 * t, 4 * sag * t * (1 - t), 0 * t], -1)
    thick = r * (.55 + .9 * np.sin(np.pi * t))
    return (np.linalg.norm(P - c, axis=-1) - thick - r * .28 * np.cos(P[..., 0] / r * 3.1) * np.cos(P[..., 1] / r * 3.3 + 1)) * .75


def dial(P):
    """What frames a clock on a great roof: a moulded ring on a plinth, a robed figure leaning on it from either side, crossed keys and a crown above. One high."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    d = slab(P, (0, .045, 0), (.50, .045, .13), soft=.01)
    d = np.minimum(d, slab(P, (0, .110, 0), (.45, .030, .115), soft=.008))
    q = np.hypot(x, y - .425)
    d = np.minimum(d, np.maximum(np.maximum(q - .245, np.abs(z) - .075), -y))
    d = np.minimum(d, np.hypot(q - .262, z - .062) - .030)
    d = np.minimum(d, np.hypot(q - .218, z - .074) - .012)
    d = np.minimum(d, slab(P, (0, .21, 0), (.20, .09, .085), soft=.02))
    for s in (-1, 1):  # scrolls running down from the ring, and somebody on them
        w = np.hypot(x - s * .33, y - .22)
        d = np.minimum(d, np.maximum(w - .085 + .012 * ridge(w * 70, 1.2), np.abs(z) - .075))
        d = blend(d, figure(leaned(P, (s * .385, .145, .045), -s * .30, .60, s * .45), side=s, right="out" if s > 0 else "breast", left="side" if s > 0 else "book", beard=False, woman=s < 0, seed=40 + s) * .60, .012)
    d = np.minimum(d, keys(P, (0, .72, .03), .22))
    return np.minimum(d, np.minimum(tiara(P, (0, .712, .0), .28), slab(P, (0, .70, 0), (.09, .03, .06), soft=.01)))


def shield(P):
    """A coat of arms: a bulging oval in a frame of scrolls, keys behind it, a crown over it, garlands to both sides. One high."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    e = np.hypot(x / .22, (y - .38) / .30)
    d = np.maximum((e - 1) * .22, np.abs(z - .05 * np.clip(1 - e, 0, 1)) - .045)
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
    for r, w in ((.018, .55), (.045, .45)):
        air = air + w * np.clip(ndimage.gaussian_filter(free, r * reach / h) * 1.9 - .10, 0, 1)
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


def main():
    got = {}
    jobs = [(str(i), 1, lambda P, who=who: figure(P, **who), (-.30, -.02, -.19), (.24, 1.09, .23), 1 / FINE) for i, who in enumerate(CAST)]
    jobs.append(("c", .1, capital, (-2.5, -.06, -2.5), (2.5, TALL + .08, 2.5), .034, 3, 3000, 1300))
    jobs.append(("k", 1, dial, (-.66, -.02, -.30), (.66, 1.05, .30), 1 / 150, 1, 5200, 1500))
    jobs.append(("s", 1, shield, (-.60, .02, -.14), (.60, 1.05, .20), 1 / 150, 1, 3600, 1100))
    for i, scale, *job in jobs:
        for size, (p, n, a, f) in zip("nf", carve(*job)):
            got |= {f"{size}{i}p": np.round(p * 20000 * scale).astype(np.int16), f"{size}{i}n": np.round(n * 127).astype(np.int8), f"{size}{i}a": np.round(a * 255).astype(np.uint8), f"{size}{i}t": f.astype(np.uint16)}
            print(i, size, len(p), len(f))
    np.savez_compressed(OUT, **got)
    print(OUT, OUT.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    sys.exit(main())

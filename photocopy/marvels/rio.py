"""Christ the Redeemer on the Corcovado: thirty metres of concrete under a skin of soapstone, his arms spread over Rio, on an eight-sided base of dark granite with a chapel in it.
He is told as a body is felt: how far every spot of the air is from his robe, his hair, his fingers; a skin is then drawn where that is nothing."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..gothic import BLANK, GLASS, IRON, LEVEL, TIMBER, TRIM
from .domes import _arched, _band, _loop, _open, _walls

NAME = "Christ the Redeemer"
# (The map has no outline of him, only the hole he leaves in the pavement round his feet. `alone`: he is raised at `front` although no building of the map is there.)
ROWS = [dict(name=NAME, at=(-22.951917, -43.210464), front=(-22.951912, -43.210426), way=261.1, level="front", alone=True)]
BASE = 8.0  # how high he stands
HALF, CUTS = 3.95, 1.35  # the base's half breadth, and what its corners lose
PLAN = [(0, -HALF + CUTS), (0, HALF - CUTS), (CUTS, HALF), (2 * HALF - CUTS, HALF), (2 * HALF, HALF - CUTS), (2 * HALF, -HALF + CUTS), (2 * HALF - CUTS, -HALF), (CUTS, -HALF)]
HUES = ["#" + "".join(f"{round(a + (b - a) * k / 23):02x}" for a, b in zip((198, 198, 187), (150, 153, 143))) for k in range(24)]  # soapstone, from where the rain washes it to where it never comes


def ground(name: str) -> list:
    return PLAN


def wear(name: str) -> dict:
    return {BLANK: (K.STONE, "#67635e", .8), TRIM: (K.STONE, "#78746e", 5.1), LEVEL: (K.STONE, "#8b8780", 1.2), GLASS: (K.PANE, "#23282b", 0), TIMBER: (K.WOOD, "#4a3022", .3), IRON: (K.METAL, "#3b3833", 0)}


# ------------------------------------------------------------------------------------------------ a skin round a shape

def _skin(M, S, far, box, step, seed=0) -> None:
    """The surface where `far(x, y, z)` is nothing: x to his left, y up from his feet, z before him. One corner in every cell that it crosses, the mean of where it cuts the cell's edges."""
    X, Y, Z = (np.arange(a, b + step, step) for a, b in box)
    G = np.meshgrid(*((np.arange((len(q) + 5) // 6) * 6 + 2.5) * step + q[0] for q in (X, Y, Z)), indexing="ij")
    F = np.repeat(np.repeat(np.repeat(far(*G), 6, 0), 6, 1), 6, 2)[:len(X), :len(Y), :len(Z)].astype(float)
    near = np.nonzero(np.abs(F) < 7 * step + .35)  # (only there it is worth a closer look)
    F[near] = far(X[near[0]], Y[near[1]], Z[near[2]])
    F = np.where(np.abs(F) < 1e-6, 1e-6, F)
    low = [np.array(v) for v in np.ndindex(2, 2, 2)]
    n = tuple(np.array(F.shape) - 1)
    cut = lambda c: F[c[0]:n[0] + c[0], c[1]:n[1] + c[1], c[2]:n[2] + c[2]]
    inside = sum((cut(c) < 0).astype(int) for c in low)
    at = np.argwhere((inside > 0) & (inside < 8))
    number = np.full(n, -1)
    number[tuple(at.T)] = np.arange(len(at))
    total, many = np.zeros((len(at), 3)), np.zeros(len(at))
    for a in low:
        for k in range(3):
            if a[k]:
                continue
            b = a.copy()
            b[k] = 1
            p, q = F[tuple((at + a).T)], F[tuple((at + b).T)]
            on = p * q < 0
            t = np.where(on, p / np.where(on, p - q, 1), 0)
            spot = np.repeat(a[None].astype(float), len(at), 0)
            spot[:, k] = t
            total[on] += spot[on]
            many += on
    P = np.array([X[0], Y[0], Z[0]]) + (at + total / many[:, None]) * step
    T = []
    for k in range(3):  # a face for every edge of the grid that it crosses, between the four cells round it
        i, j = (k + 1) % 3, (k + 2) % 3
        hi = [slice(None)] * 3
        lo = [slice(None)] * 3
        hi[k], lo[k] = slice(1, None), slice(None, -1)
        E = np.argwhere(F[tuple(lo)] * F[tuple(hi)] < 0)
        E = E[(E[:, i] > 0) & (E[:, j] > 0) & (E[:, i] < n[i]) & (E[:, j] < n[j])]
        di, dj = np.eye(3, dtype=int)[i], np.eye(3, dtype=int)[j]
        q = np.stack([number[tuple(e.T)] for e in (E - di - dj, E - dj, E, E - di)], 1)
        q = np.where((F[tuple(E.T)] < 0)[:, None], q, q[:, ::-1])
        c = [P[q[:, a]] for a in range(4)]
        flat = [(lambda m, n_: (m * n_).sum(1) / np.maximum(np.linalg.norm(m, axis=1) * np.linalg.norm(n_, axis=1), 1e-12))(np.cross(c[a + 1] - c[a], c[a + 2] - c[a]), np.cross(c[a + 2] - c[a], c[(a + 3) % 4] - c[a])) for a in (0, 1)]
        q = np.where((flat[0] >= flat[1])[:, None], q, np.roll(q, -1, 1))  # (cut along the diagonal that leaves it flattest)
        T += [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]
    T = np.concatenate(T)
    e = .35 * step
    g = lambda d: far(*(P + np.array(d) * e).T) - far(*(P - np.array(d) * e).T)
    N = np.stack([g(d) for d in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], 1)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    # how much of the sky it sees: how soon one is clear of him, a step and three steps out
    light = np.clip(.5 * far(*(P + N * .35).T) / .35 + .5 * far(*(P + N * 1.1).T) / 1.1, 0, 1)
    light = np.clip(light * (.82 + .18 * np.clip(N[:, 1] + .6, 0, 1)), 0, 1)
    turn = lambda q: np.stack([-S.e[1] * q[:, 0] - S.e[0] * q[:, 2], q[:, 1], S.e[0] * q[:, 0] - S.e[1] * q[:, 2]], 1)
    c = S.w(HALF, 0)
    W, V, m = turn(P) + (c[0], S.y + BASE, c[1]), turn(N), len(M.P)
    # (the page wraps stone round whatever is carved, by this number: ornament.CUT)
    M.P += [tuple(q) for q in W.tolist()]
    M.dress(TRIM, len(P))
    shade = np.clip((1 - light) * 1.15 - .08 + .06 * np.sin(P[:, 0] * 1.7 + P[:, 1] * .9) * np.sin(P[:, 1] * 2.3 - P[:, 0] * .4), 0, 1)
    M.C[m:] = [HUES[k] for k in (shade * (len(HUES) - 1)).round().astype(int)]
    M.F[m:] = [M.water + 1] * len(P)  # (soot.py lays no ledges' shadows on him)
    M.N += [tuple(q) for q in V.tolist()]
    M.U += [(o.CUT + 40 * a, 1.0 if getattr(M, "plain", False) is True else 0.0) for a in (.35 + .65 * light).tolist()]
    M.K += [TRIM] * len(P)
    M.R += [0] * len(P)
    a, b, d = (W[T[:, k]] for k in range(3))
    T = (T if (np.cross(b - a, d - a) * V[T[:, 0]]).sum() > 0 else T[:, ::-1]) + m
    M.T += [tuple(q) for q in T.tolist()]


def _with(a, b, k):
    """Two shapes grown together, k metres soft."""
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def _less(a, b, k):
    """The first with the second scooped out of it."""
    return -_with(-a, b, k)


def _egg(x, y, z, c, r):
    p, q, s = (x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]
    l = np.sqrt(p * p + q * q + s * s)
    return l * (l - 1) / np.maximum(np.sqrt((p / r[0]) ** 2 + (q / r[1]) ** 2 + (s / r[2]) ** 2), 1e-6)


def _limb(x, y, z, a, b, r0, r1):
    """A round limb from a to b."""
    d = np.subtract(b, a)
    t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d @ d), 0, 1)
    return np.sqrt((x - a[0] - d[0] * t) ** 2 + (y - a[1] - d[1] * t) ** 2 + (z - a[2] - d[2] * t) ** 2) - r0 - (r1 - r0) * t


def _step(a, b, t):
    t = np.clip((t - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _pleat(t):
    """A fold of heavy cloth across its breadth, -1 to 1: it swells slowly and falls back at once."""
    return np.where(t < .35, _step(-1, .35, t), 1 - _step(.35, 1, t))


# ------------------------------------------------------------------------------------------------ his robe

BODY = np.array([  # height, half breadth, half depth
    (-.2, 3.42, 2.75), (.4, 3.36, 2.7), (2, 3.18, 2.5), (5, 3.02, 2.3), (9, 2.92, 2.14), (13, 2.80, 2.0), (16, 2.66, 1.86), (18.5, 2.58, 1.80), (21, 2.72, 1.84), (23, 2.95, 1.80), (24.3, 2.9, 1.62), (25.1, 2.45, 1.38), (25.7, 1.7, 1.12), (26.2, .95, .85), (26.5, .5, .5)])
# folds of the skirt: where they fall (radians from the front) at the hem and at the waist, half breadth, depth
SKIRT = [(-2.62, -2.5, .26, .34), (-2.05, -1.95, .24, .32), (-1.55, -1.45, .22, .36), (-1.12, -.98, .19, .34), (-.74, -.60, .17, .46), (-.40, -.30, .15, .34), (-.08, -.02, .15, .50), (.24, .24, .13, .30), (.52, .44, .15, .48), (.86, .70, .16, .32),
         (1.22, 1.02, .20, .42), (1.68, 1.5, .23, .34), (2.15, 2.0, .24, .32), (2.62, 2.5, .24, .34), (3.10, 3.0, .22, .36)]
CLOAK = [(-.75, .30, .24), (-1.65, .36, .27), (-2.7, .42, .30), (-3.95, .5, .30), (-5.4, .55, .26), (-7.0, .6, .20)]  # folds of the cloak under its upper edge: how far down, half breadth, depth


def _robe(x, y, z, hollow=True):
    x, y, z = np.broadcast_arrays(x, y, z)
    r, a = np.hypot(x, z), np.arctan2(x, z)
    wide, deep = np.interp(y, BODY[:, 0], BODY[:, 1]), np.interp(y, BODY[:, 0], BODY[:, 2])
    p = 2.35
    edge = ((np.abs(np.sin(a)) / wide) ** p + (np.abs(np.cos(a)) / deep) ** p) ** (-1 / p)
    # the gown hangs in deep pleats from the hips
    k, fold = 1 - _step(9.5, 15.5, y), 0.0
    for a0, a1, w, d in SKIRT:
        m = a0 + (a1 - a0) * np.clip(y / 15, 0, 1) + .02 * np.sin(y * .7 + a0 * 5)
        t = (np.mod(a - m + math.pi, 2 * math.pi) - math.pi) / (w * 1.12)
        fold = np.maximum(fold, d * _pleat(np.clip(t, -1, 1)))
    out = (fold - .16) * k
    front = _step(-.2, .55, np.cos(a))
    # the cloak: up from his right hip over his chest to the left shoulder, and round him to a hem that slants across the knees
    side = np.clip(x / 2.7, -1, 1)
    top = 18.4 + 3.1 * side + 1.2 * side ** 2 + 1.0 * np.maximum(side, 0) ** 2
    hem = 7.6 - 2.7 * side - .9 * side ** 2
    lean = np.hypot(1, (3.1 + 2.4 * side + 2 * np.maximum(side, 0)) / 2.7)  # (where the edge climbs steeply, the cloth across it is as broad as elsewhere)
    on = 1 - _step(-.08, .16, (y - top) / lean)
    out = out + .30 * on * front * _step(-.10, .16, y - hem)
    gather = lean * (.66 + .37 * (1 - side))  # its folds run together on the shoulder
    s = (y - top) / gather
    for c, w, d in CLOAK:
        sag = .35 * (1 - side ** 2)
        out = out + front * on * d * np.cos(np.clip((s - c + sag + .08) / (w * 1.5), -1, 1) * math.pi / 2) ** 1.3 * _step(-1.02, -.55, side) * (1 - .85 * _step(.45, 1, side))
    out = out + .16 * on * front * np.exp(-((s + .2) / .28) ** 2)  # the roll of its upper edge
    # the gown over the breast: slack between the shoulders
    bare = (1 - on) * front * (1 - _step(24.6, 25.8, y))
    for c in (19.6, 20.7, 21.8, 22.9, 23.9):
        line = c + .42 * np.abs(x) ** 1.5 * (1 + .05 * (c - 20))
        out = out + .17 * bare * _pleat(np.clip((y - line) / .42, -1, 1))
    # his back: long falls of cloth from the shoulders
    back = _step(.1, .7, -np.cos(a)) * _step(13, 17, y) * (1 - _step(23.6, 25.2, y))
    for m in (2.25, 2.65, 3.05, 3.5, 3.95):
        t = (np.mod(a, 2 * math.pi) - m) / .22
        out = out + back * .28 * _pleat(np.clip(t, -1, 1))
    body = np.maximum((r - edge - out) * .86, np.maximum(-y - .15, y - 26.4))
    # the opening at his throat
    v = np.abs(x) * .95 + 23.75 - y
    body = np.where(z > 0, body - .13 * np.exp(-((v + .16) / .16) ** 2) * _step(23.4, 23.9, y) * (1 - _step(25.6, 26.1, y)), body)
    # his toes on the ledge
    for s_ in (-1, 1):
        foot = _egg(x, y, z, (s_ * .82, .25, 2.75), (.46, .42, .95))
        body = np.minimum(body, foot)
    return _with(body, _sleeve(x, y, z, hollow), .75)


def _sleeve(x, y, z, hollow=True):
    """Both his arms in their wide sleeves, that hang from them like a sail."""
    u = np.abs(x)
    top, low = 25.62 - .058 * u - .0022 * u * u, np.interp(u, [0, 2.6, 5, 8, 11.6], [18.7, 19.3, 20.5, 21.4, 21.95])
    low = low + .10 * np.sin(u * 1.9) * _step(3, 5, u)
    s = np.clip((top - y) / (top - low), 0, 1)
    full = np.interp(u, [0, 3, 7, 11.6], [1.42, 1.28, 1.05, .98])
    h = top - low
    r = 1.02 / h  # how much of its height the arm itself takes
    arm = np.sqrt(np.clip(1 - (1 - np.minimum(s / r, 1)) ** 2, 0, 1))
    thick = full * np.where(s < r, arm, 1 - .60 * _step(r * .8, .92, s))
    tilt = -.10 + .25 * s * np.where(x > 0, 1, .8)
    fold = 0.0
    for c, w, d, a, b in ((.36, .10, .20, 2.4, 9.5), (.50, .09, .26, 3.4, 11.8), (.635, .085, .24, 2.6, 10.6), (.77, .08, .24, 4.2, 11.8), (.90, .075, .20, 2.8, 11.8)):
        line = c + .07 * np.sin(u * .55 + c * 9) - .05 * (u - 7) / 5
        fold = fold + d * _pleat(np.clip((s - line) / w, -1, 1)) * _step(a - 1, a + 1.6, u) * (1 - _step(b - 1.4, b + .6, u))
    d = np.maximum((np.abs(z - tilt) - thick * .93 - fold) * .8, np.maximum(y - top, low - y))
    end = 11.45 - .16 * (top - y) + .10 * (z + .5)
    d = np.maximum(d, u - end)
    if not hollow:
        return d
    cave = np.maximum(np.maximum(np.abs(z - tilt) - thick * .93 + .30, np.maximum(y - top + .34, low - y + .22)), 9.9 - u)
    return np.maximum(d, -cave)


def _hand(x, y, z):
    """One hand, its palm to the city, and the wrist in a narrow cuff."""
    u = np.abs(x)
    q = lambda a, b, r0, r1: _limb(u, y, z, a, b, r0, r1)
    d = q((9.7, 24.02, .02), (11.55, 24.0, .02), .58, .43)
    cuff = np.maximum(q((9.7, 24.02, .02), (11.5, 24.0, .02), .60, .50), u - 11.42)
    bx, by, bz = np.abs(u - 12.13) - .44, np.abs(y - 24.0 - .03 * (u - 12)) - .46, np.abs(z - .02) - .05
    palm = np.sqrt(np.maximum(bx, 0) ** 2 + np.maximum(by, 0) ** 2 + np.maximum(bz, 0) ** 2) + np.minimum(np.maximum(bx, np.maximum(by, bz)), 0) - .20
    d = _with(d, palm, .28)
    d = _with(d, _egg(u, y, z, (11.95, 24.34, .18), (.42, .27, .20)), .16)  # the ball of the thumb
    d = _less(d, _egg(u, y, z, (12.2, 23.98, .42), (.36, .30, .22)), .16)
    for k, (h, l) in enumerate(((.46, 1.16), (.155, 1.34), (-.15, 1.24), (-.44, .95))):
        a, r = (12.55, 24.0 + h, .02), .168 - .014 * (k == 3)
        b = (12.62 + l * .52, 24.0 + h * 1.12 - .03 * k, .06)
        c = (12.62 + l, 24.0 + h * 1.16 - .10 - .03 * k, .20 + .03 * k)
        d = _with(d, _with(q(a, b, r, r * .9), q(b, c, r * .92, r * .72), .03), .06)
    d = _with(d, _with(q((11.85, 24.35, .10), (12.32, 24.86, .20), .20, .17), q((12.32, 24.86, .20), (12.78, 25.12, .22), .165, .12), .04), .12)
    return np.minimum(d, cuff)


# ------------------------------------------------------------------------------------------------ his head

HEAD, BOW = (0.0, 28.02, .42), math.radians(15)


def _face(x, y, z):
    c, s = math.cos(BOW), math.sin(BOW)
    y, z = y - HEAD[1], z - HEAD[2]
    x, y, z = np.broadcast_arrays(x, y, z)
    neck = _limb(x, y, z, (0, -3.0, -.35), (0, -.8, -.12), 1.0, .74)
    y, z = y * c + z * s, z * c - y * s
    u = np.abs(x)
    L = lambda a, b, r0, r1: _limb(u, y, z, a, b, r0, r1)
    E = lambda c_, r: _egg(u, y, z, c_, r)
    d = _with(_egg(x, y, z, (0, .52, -.05), (1.10, 1.25, 1.28)), _egg(x, y, z, (0, -.22, .42), (.86, 1.22, .86)), .35)
    d = _with(d, E((.46, -.10, .92), (.30, .24, .26)), .25)  # cheekbones
    d = _with(d, _egg(x, y, z, (0, -1.02, .74), (.56, .55, .46)), .25)
    d = _less(d, E((.40, .20, 1.45), (.30, .19, .30)), .16)  # the eyes lie deep
    d = _with(d, L((.17, .43, 1.22), (.66, .40, .98), .10, .08), .12)
    d = _with(d, E((.39, .17, 1.03), (.20, .13, .15)), .04)
    d = _with(d, L((.24, .235, 1.14), (.55, .20, 1.03), .055, .05), .04)  # lids, cast down
    d = _with(d, _limb(x, y, z, (0, .42, 1.20), (0, -.22, 1.46), .10, .145), .10)
    d = _with(d, E((.12, -.25, 1.33), (.10, .09, .13)), .05)
    d = _with(d, _egg(x, y, z, (0, -.60, 1.20), (.25, .065, .12)), .04)
    d = _with(d, _egg(x, y, z, (0, -.735, 1.19), (.21, .07, .11)), .04)
    # a short beard, parted at the chin, and a moustache that runs into it
    a = np.arctan2(x, z)
    lock = np.abs(np.sin(a * 13 + 1.6 * np.sin(y * 2.4) * np.sign(x)))
    beard = _with(_egg(x, y, z, (0, -1.28, .80), (.62, .62, .47)), L((.20, -1.45, .90), (.13, -1.92, .98), .34, .12), .2)
    beard = _with(beard, L((.76, -.35, .55), (.52, -1.1, .82), .19, .27), .25)
    beard = _less(beard, _egg(x, y, z, (0, -.67, 1.42), (.31, .17, .26)), .08)
    d = _with(d, beard - .06 * lock + .02, .05)
    d = _with(d, L((.04, -.44, 1.30), (.42, -.80, 1.05), .10, .075) - .02 * lock, .05)
    # hair, parted in the middle, that falls in waves on his shoulders
    wave = .10 * np.sin(y * 2.7 + .5)
    strand = np.abs(np.sin(9 * np.arctan2(u + .02, z + .25) + 1.3 * np.sin(y * 2.7) + 2.2 * y * _step(.6, 1.6, y)))
    cap = _less(_egg(x, y, z, (0, .52, -.12), (1.27, 1.42, 1.45)), _egg(x, y, z, (0, -.22, 1.32), (.88, 1.30, .95)), .10)
    locks = _with(L((.96, .75, .40), (1.03, -.35, .26), .36, .37), L((1.03, -.35, .26), (1.08, -1.35, .06), .37, .37), .1)
    locks = _with(locks, L((1.08, -1.35, .06), (1.24, -2.2, .0), .37, .18), .1)
    nape = _with(_egg(x, y, z, (0, -.60, -.72), (1.18, 1.65, .82)), _egg(x, y, z, (0, -1.7, -.75), (1.05, .8, .55)), .3)
    hair = _with(_with(cap, locks - wave * .6, .22), nape, .3) - .085 * strand + .05
    hair = hair + .13 * np.exp(-(x / .07) ** 2) * _step(.6, 1.2, y)
    return _with(_with(d, hair, .05), neck, .12)


def raise_(M, S, fine: bool) -> None:
    _base(M, S, fine)
    k = 1.0 if fine else 2.9
    _skin(M, S, _robe if fine else lambda x, y, z: _robe(x, y, z, False), ((-11.9, 11.9), (-.4, 26.8), (-3.4, 4.0)), .112 * (k if fine else 2.2))
    _skin(M, S, _face, ((-1.95, 1.95), (24.9, 30.6), (-1.9, 2.6)), .056 * k)
    for s in (-1, 1):
        _skin(M, S, _hand, (sorted((s * 10.2, s * 14.4)), (23.0, 25.6), (-1.0, 1.0)), .052 * k)


def _base(M, S, fine) -> None:
    """Great blocks of dark granite, a plinth, a ledge to stand on; the chapel's door is behind."""
    top = _loop(PLAN)
    for W in _walls(M, S, PLAN):
        back = (W.p[0] + W.q[0]) / 2 > 2 * HALF - .1
        L = W.L
        g = shapely.box(0, -1.2, L, BASE - .5)
        if back:
            _open(W, g, [_arched(L / 2, 1.9, .3, 3.5, 8)], .7, BLANK, TIMBER)
            W.plate(_arched(L / 2, 2.4, .3, 3.75, 8).difference(_arched(L / 2, 1.9, .3, 3.5, 8)), .10, 0, TRIM)
            W.box(L / 2 - 1.5, L / 2 + 1.5, -.1, .3, 0, .9, LEVEL)
        else:
            W.plate(g, 0, -.4, BLANK)
        if fine:  # its courses
            n = 7
            for i in range(n):
                y0, y1 = .95 + (BASE - 1.55) * i / n, .95 + (BASE - 1.55) * (i + 1) / n
                q = max(1, round(L / 1.35))
                for j in range(q + (i % 2)):
                    x0, x1 = (L * max(j - (i % 2) / 2, 0) / q, L * min(j + 1 - (i % 2) / 2, q) / q)
                    if x1 - x0 > .15 and not (back and y0 < 4.0 and x0 < L / 2 + 1.35 and x1 > L / 2 - 1.35):
                        W.box(x0 + .02, x1 - .02, y0 + .02, y1 - .02, 0, .05, BLANK)
    _band(M, S, PLAN, [(0, -1.2), (.38, -1.2), (.38, .62), (.30, .78), (0, .95)], BLANK)
    _band(M, S, PLAN, [(0, BASE - .62), (.10, BASE - .6), (.16, BASE - .42), (.40, BASE - .34), (.40, BASE - .06), (0, BASE)], TRIM)
    M.level([S.w(*p) for p in top], S.y + BASE, TRIM)

"""A sphinx: a lion lying down with the head of a king in his folded cloth. Giza's, seventy-three metres of living rock, or one of an avenue of them. A word of a place file (things.py).

Its shape is told once, as distances to a few rounded forms measured in photographs of Giza's (a head 8.8 m wide in its cloth on a neck worn thin, a chest that comes forward five metres on
its way down, paws of fifteen metres), and the skin is drawn where that distance is nought. `worn` eats it as the wind has eaten that one: the hard beds of the rock stand out from
the soft ones, and the nose is gone. Nobody's likeness: the face is the calm one that all kings were given.
"""

from __future__ import annotations

import math

import numpy as np

from .buildings import BLANK
from .pyramid import CODE
from .slot import _noise


def words(number, several, among, colour, size) -> dict:
    """What it must say, and what else it may."""
    return {"sphinx": ({"tall": size(40)}, {"at": several(number(-400, 400), number(-60, 850), number(-400, 400)), "worn": number(0, 1), "clad": colour, "head": colour})}


def _curve(y, *pairs):
    x, v = zip(*pairs)
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(x, v)(np.clip(y, x[0], x[-1]))


def _ball(P, c, r):
    """About how far outside an ellipsoid."""
    q = [(P[i] - c[i]) / r[i] for i in range(3)]
    k = np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2)
    return (k - 1) * min(r)


def _box(P, c, h, round_):
    q = [np.abs(P[i] - c[i]) - (h[i] - round_) for i in range(3)]
    return np.sqrt(sum(np.maximum(v, 0) ** 2 for v in q)) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - round_


def _ring(X, Z, w, front, back, n=2.6):
    """Outside a level cut that is `w` to either side and runs from `front` to `back`."""
    m, d = (front + back) / 2, np.maximum((front - back) / 2, .05)
    k = (np.abs(X / w) ** n + np.abs((Z - m) / d) ** n + 1e-9) ** (1 / n)
    return (k - 1) * np.minimum(w, d)


def _join(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def _less(a, b, k):
    return -_join(-a, b, k)


def head(X, Y, Z, worn: float):
    """Metres of Giza's: its floor is 0, the mouth stands at z 0 and the crown at 20.2."""
    A = np.abs(X)
    # the cloth: flat on top, wide beside the jaw and cut off there, its front edges a sharp fold behind the ears (measured in a photograph from the side: from the lips
    # 4.4 m back to the fold and 9.5 to the back of the cloth, whose hem is level with the mouth)
    w = _curve(Y, (15.2, 4.35), (16.0, 4.40), (17.0, 4.12), (18.0, 3.66), (19.0, 3.08), (19.7, 2.6), (20.2, 1.9))
    fore = _curve(Y, (15.4, -4.35), (17.0, -3.85), (18.4, -3.0), (19.4, -2.2), (20.2, -1.9)) - .30 * np.maximum(A - 2.1, 0)
    back = _curve(Y, (15.2, -9.2), (15.8, -9.45), (16.5, -9.5), (17.9, -8.95), (19.0, -8.1), (19.8, -7.2), (20.2, -6.0))
    hem = 15.72 - .16 * np.maximum(A - 2.4, 0) + worn * (.16 * np.sin(X * 2.1 + .8) + .12 * np.sin(Z * 1.7))
    cloth = np.maximum(np.maximum(_ring(X, Z, w, fore + 1.4, back, 2.7), Z - fore), np.maximum(Y - 20.18 + .03 * A ** 2, hem - Y))
    cloth = cloth + .035 * np.sin(Y * 9.5 - .9 * A) * np.clip((A - 2.4) / .6, 0, 1) * (1 - .6 * worn)  # its pleats
    wide = _curve(Y, (14.4, 1.35), (14.9, 1.85), (15.8, 2.18), (17.2, 2.32), (18.8, 2.26), (19.6, 2.1), (20.1, 1.8))
    out = _curve(Y, (14.45, -.72), (14.85, -.24), (15.3, -.18), (15.9, -.10), (16.5, -.30), (17.6, -.46), (18.3, -.42), (19.0, -.72), (19.7, -1.25), (20.15, -1.9))
    face = np.maximum(_ring(X, Z, wide, out, out - 6.5, 2.7), np.maximum(14.4 - Y, Y - 20.15 + .03 * A ** 2))
    # brow, sockets, lids, cheeks, lips and chin
    face = _join(face, _ball((A, Y, Z), (1.05, 18.36 - .10 * (A - 1.0) ** 2, -.80), (.80, .20, .42)), .25)
    face = _less(face, _ball((A, Y, Z), (1.02, 17.84, -.12), (.70, .30, .46)), .14)
    face = _join(face, _ball((A, Y, Z), (1.02, 17.80, -.74), (.52, .17, .42)), .04)
    face = _join(face, _ball((A, Y, Z), (1.02, 17.99, -.62), (.62, .06, .36)), .03)
    face = _join(face, _ball((A, Y, Z), (1.20, 16.75, -.78), (.75, .62, .50)), .5)
    face = _join(face, _ball((X, Y, Z), (0, 16.12 - .06 * A ** 2, -.18), (.82, .15, .30)), .06)
    face = _join(face, _ball((X, Y, Z), (0, 15.80 + .05 * A ** 2, -.20), (.68, .16, .30)), .06)
    face = _less(face, _ball((X, Y, Z), (0, 15.965, .06), (.98, .045, .24)), .03)
    face = _join(face, _ball((X, Y, Z), (0, 15.05, -.42), (.70, .36, .40)), .25)
    nose = _join(_ball((X, Y, Z), (0, 16.72, -.12), (.50, .32, .50)), _ball((X, Y, Z), (0, 17.3, -.25), (.26, .80, .38)), .15)
    if worn > .3:  # of Giza's a scar is left
        face = _less(face, _ball((X, Y, Z), (.05, 16.85, .02), (.46, .58, .46)), .10)
    else:
        face = _join(face, nose, .12)
    ear = np.maximum(_ball((A, Y, Z), (2.56, 17.72, -3.15), (.44, 1.05, .70)), -_ball((A, Y, Z), (2.98, 17.8, -2.95), (.28, .66, .36)))
    band = np.maximum(np.maximum(_ring(X, Z, wide + .05, out + .05, out - 6.5, 2.7), 19.12 - Y), Y - 19.5)  # the band over his brow
    f = np.minimum(_join(cloth, face, .12), np.minimum(ear, band))
    neck = np.maximum(_ring(X, Z, _curve(Y, (11.0, 5.0), (12.2, 4.5), (13.2, 3.8), (14.2, 3.45), (15.8, 3.5)), _curve(Y, (11.0, .3), (12.3, -.75), (13.2, -1.6), (14.2, -1.95), (15.5, -2.0)),
                            _curve(Y, (11.0, -10.0), (12.2, -9.1), (13.4, -8.6), (15.0, -8.75), (15.8, -8.95)), 2.2), Y - 16)
    return f, neck


def body(X, Y, Z):
    A = np.abs(X)
    w = _curve(Z, (-60, 6.0), (-52, 6.6), (-42, 5.9), (-28, 5.0), (-14, 5.3), (-5, 5.9), (6, 5.6)) * (1 - .42 * np.clip((Y - 3) / 9.2, 0, 1.1) ** 2.2)
    top = _curve(Z, (-60, 9.0), (-54, 11.2), (-46, 12.0), (-30, 11.0), (-16, 11.3), (-8, 12.0), (2, 12.2))
    fore = _curve(Y, (0, 5.2), (4, 4.3), (7, 2.7), (9.5, .9), (11, -.4), (12.5, -1.4))
    trunk = np.maximum(A - w, np.maximum(Y - top, np.maximum(Z - fore + .045 * A ** 2, -58.5 - Z + .05 * A ** 2)))
    trunk = _join(trunk, _ball((A, Y, Z), (4.6, 3.9, -46.5), (4.5, 6.4, 10.5)), 1.4)  # the haunch
    trunk = _join(trunk, _ball((A, Y, Z), (4.0, 5.0, -4.0), (2.6, 5.2, 7.0)), 1.2)  # the shoulder
    paws = _box((A, Y, Z), (4.0, 1.4, 9.5), (2.05, 2.3, 10.4), 1.65)
    toes = np.clip((Z - 16.8) / 2, 0, 1) * .30 * np.maximum(np.cos((A - 4.0) * math.pi / .97 + math.pi), -.2)
    hind = _box((A, Y, Z), (8.0, .8, -36.5), (1.45, 1.7, 9.0), 1.2)
    tail = _box((X, Y, Z), (8.9, .6, -50.0), (.8, 1.0, 6.0), .7)
    return trunk, _join(np.minimum(paws + toes, hind), tail, .3)


def _nets(f, axes):
    """The skin where a field of distances passes nought: one corner in every cell it crosses, one face over every edge."""
    neg = f < 0
    n = np.array(f.shape) - 1
    total, count = np.zeros((*n, 3)), np.zeros(n)
    edges = []
    for ax in range(3):
        a, b = [slice(None)] * 3, [slice(None)] * 3
        a[ax], b[ax] = slice(0, -1), slice(1, None)
        fa, fb = f[tuple(a)], f[tuple(b)]
        hit = neg[tuple(a)] != neg[tuple(b)]
        i = np.argwhere(hit)
        t = (fa[hit] / (fa[hit] - fb[hit]))
        at = i.astype(float)
        at[:, ax] += t
        o1, o2 = [k for k in range(3) if k != ax]
        for d1 in (0, 1):
            for d2 in (0, 1):
                c = i.copy()
                c[:, o1] -= d1
                c[:, o2] -= d2
                ok = (c >= 0).all(1) & (c < n).all(1)
                np.add.at(total, tuple(c[ok].T), at[ok])
                np.add.at(count, tuple(c[ok].T), 1)
        edges.append((ax, i, neg[tuple(a)][hit]))
    used = count > 0
    index = np.full(n, -1)
    index[used] = np.arange(used.sum())
    P = total[used] / count[used][:, None]
    P = np.stack([np.interp(P[:, k], np.arange(len(axes[k])), axes[k]) for k in range(3)], 1)
    T = []
    for ax, i, inside in edges:
        o1, o2 = [(ax + 1) % 3, (ax + 2) % 3]
        ok = (i[:, o1] > 0) & (i[:, o2] > 0) & (i[:, o1] < n[o1]) & (i[:, o2] < n[o2])
        i, inside = i[ok], inside[ok]
        q = []
        for d1, d2 in ((1, 1), (0, 1), (0, 0), (1, 0)):
            c = i.copy()
            c[:, o1] -= d1
            c[:, o2] -= d2
            q.append(index[tuple(c.T)])
        q = np.stack(q, 1)
        q[~inside] = q[~inside][:, ::-1]
        T += [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]
    return P, np.concatenate(T)


def _beds(X, Y, Z):
    """How far the wind has eaten in: the rock lies in beds of a foot to a metre and a half, dipping a little, hard ones and soft ones by turns, and none keeps on all the way round."""
    y = Y + .018 * Z + .10 * _noise(X / 5 + Z / 6, Y / 9, 5)
    deep = np.abs(_noise(y / .95, X / 40 + Z / 60, 11)) ** .7 * .75 + np.abs(_noise(y / .38 + 9, X / 14 + Z / 17, 12)) * .28
    return deep * (.75 + .5 * _noise(X / 3.1 + Z / 4.3, Y / 2.2, 13)) + .16 * _noise(X / 1.1 + Z / 1.3, Y / .8, 14)


def build(M, p: dict) -> tuple[float, float]:
    """Into the kit, in the axes of the thing; and the spot a `turn` goes round."""
    tall, worn = float(p["tall"]), float(p.get("worn", 0))
    k = tall / 20.2
    ox, oy, oz = (float(v) for v in p.get("at", (0, 0, 0)))
    stuff, tone, _ = M.wear[BLANK]
    clad, crown = p.get("clad", tone), p.get("head", tone)
    rough = 1 if tall > 8 else 2.4

    def field(which):
        def f(P):
            X, Y, Z = P
            if which == "head":
                h, neck = head(X, Y, Z, worn)
                eat = _beds(X, Y, Z) * worn if worn else 0
                return np.maximum(_join(h + .10 * eat * np.clip((19 - Y) / 3 + .4, 0, 1), neck + .62 * eat - .22 * worn, .35), 12.35 - Y)
            trunk, laid = body(X, Y, Z)
            eat = _beds(X, Y, Z) * worn if worn else 0
            soft = np.clip((Y - 2.6 - 1.2 * _noise(Z / 9, X / 9, 21)) / 1.2, 0, 1)  # its lower half was clad again in small stones, from Thutmose's day to ours
            _, neck = head(X, Y, Z, worn)
            f = _join(trunk + (.95 * eat - .30 * worn) * soft, np.where(Y > 10, neck + .62 * eat - .22 * worn, 9), .8)
            return np.maximum(_join(f, laid, .35), np.maximum(-.6 - Y, Y - 12.6))
        return f

    way = lambda *q: np.concatenate([np.arange(a, b - 1e-6, d * rough) for a, b, d in q] + [[q[-1][1]]])  # stretches from a to b in steps of d: finest where his face is
    side, down = ((-5.4, -2.6, .26), (-2.6, 2.6, .12), (2.6, 5.4, .26)), ((12.0, 14.4, .24), (14.4, 18.8, .12), (18.8, 20.7, .19))
    for which, axes, e in (("head", (way(*side), way(*down), way((-10.2, -5.0, .34), (-5.0, -1.4, .2), (-1.4, .6, .12))), .07), ("body", (way((-11.4, 11.4, .6)), way((-1, 13, .31)), way((-60.2, 21, .92))), .2)):
        f = field(which)
        P, T = _nets(f(np.meshgrid(*axes, indexing="ij")), axes)
        N = np.stack([f([P[:, j] + (e if j == i else 0) for j in range(3)]) - f([P[:, j] - (e if j == i else 0) for j in range(3)]) for i in range(3)], 1)
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        first = len(M.P)
        y = P[:, 1]
        if which == "head":
            tones, sizes = np.where(y > 13.9, crown, tone), np.where(y > 14.3, 5.06, 5.1)  # (a hair less than one stone: the head was carved from a harder bed, and shows less of its layers)
        else:
            t, l = body(*P.T)
            stones = (l < t) | (y < 3.4 + 1.2 * _noise(P[:, 2] / 9, P[:, 0] / 9, 21))
            stones &= worn > 0
            tones, sizes = np.where(stones, clad, tone), np.where(stones, .42, 5.1)
        M.P += [(float(a) * k + ox, float(b) * k + oy, float(c) * k + oz) for a, b, c in P]
        M.N += [tuple(map(float, q)) for q in N]
        M.U += [(float(a + c) * k, float(b) * k) for a, b, c in P]
        M.S += [stuff] * len(P)
        M.C += [str(c) for c in tones]
        M.G += [float(v) for v in sizes]
        M.F += [float(CODE - 40 - v * k / s) for v, s in zip(y, sizes)]
        M.K += [BLANK] * len(P)
        M.R += [0] * len(P)
        M.T += [tuple(int(v) + first for v in t) for t in T]
    return ox, oz

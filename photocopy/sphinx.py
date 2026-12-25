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
from .slot import _noise, _shade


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
    # the cloth: flat on top, wide beside the jaw and cut off there, its front edges a sharp fold that falls nearly straight behind the ears (measured in a photograph from the side:
    # from the lips 4.1 m back to the fold at the crown, 4.9 at the hem, and 9.2 to the back of the cloth, whose hem is level with the mouth. With the fold drawn forward over the brow
    # and the back as round as a ball it was a man in a bathing cap)
    w = _curve(Y, (15.2, 4.35), (16.0, 4.40), (17.0, 4.12), (18.0, 3.74), (19.0, 3.28), (19.7, 2.92), (20.3, 2.45))
    fore = _curve(Y, (15.4, -4.95), (17.0, -4.75), (18.4, -4.45), (19.4, -4.02), (20.3, -3.62)) - .16 * np.maximum(A - 2.1, 0)
    back = _curve(Y, (15.2, -9.0), (16.1, -9.2), (16.8, -8.96), (17.9, -8.15), (19.15, -6.95), (19.85, -5.95), (20.2, -4.9))
    hem = 15.72 - .16 * np.maximum(A - 2.4, 0) + worn * (.16 * np.sin(X * 2.1 + .8) + .12 * np.sin(Z * 1.7))
    fore = fore - .34 * np.clip((w - .50 - A) / .25, 0, 1)  # its edge stands forward of what lies within: a line of light down either side of the face
    cloth = np.maximum(np.maximum(_ring(X, Z, w, fore + 1.4, back, 2.7), Z - fore), np.maximum(Y - 20.36 + .035 * A ** 2, hem - Y))
    cloth = cloth + .016 * np.sin((Y + .20 * (Z + 4.5)) * 16.5) * np.clip((-4.6 - Z) / .5, 0, 1) * (1 - .25 * worn)  # its pleats
    wide = _curve(Y, (14.4, 1.35), (14.9, 1.85), (15.8, 2.18), (17.2, 2.32), (18.8, 2.30), (19.6, 2.18), (20.2, 1.85))
    out = _curve(Y, (14.45, -.72), (14.85, -.24), (15.3, -.18), (15.9, -.10), (16.5, -.30), (17.6, -.46), (18.3, -.42), (19.0, -.62), (19.6, -.95), (20.2, -1.45))
    face = np.maximum(_ring(X, Z, wide, out, out - 6.5, 2.7), np.maximum(14.4 - Y, Y - 20.17 + .034 * A ** 2 + .045 * np.maximum(Z + 3, 0) ** 2))
    face = face - .09 * np.clip((Y - 19.0) / .16, 0, 1) * np.clip((20.1 - Y) / .9, 0, 1)  # the band over his brow: an edge below, and above it is lost in the cloth
    # brow, sockets, lids, cheeks, lips and chin
    face = _join(face, _ball((A, Y, Z), (1.05, 18.36 - .10 * (A - 1.0) ** 2, -.80), (.84, .22, .36)), .25)
    face = _less(face, _ball((A, Y, Z), (1.02, 17.82, -.06), (.92, .46, .74)), .20)
    face = _join(face, _ball((A, Y, Z), (1.04, 17.74, -.96), (.70, .32, .60)), .03)
    face = _join(face, _ball((A, Y, Z), (1.04, 18.01, -.86), (.78, .09, .50)), .04)
    face = _join(face, _ball((A, Y, Z), (1.20, 16.75, -.78), (.75, .62, .50)), .5)
    face = _join(face, _ball((X, Y, Z), (0, 16.13 - .05 * A ** 2, -.14), (.98, .17, .32)), .10)
    face = _join(face, _ball((X, Y, Z), (0, 15.80 + .05 * A ** 2, -.17), (.80, .17, .30)), .14)
    face = _less(face, _ball((X, Y, Z), (0, 15.965, .06), (1.05, .05, .10)), .03)
    face = _join(face, _ball((X, Y, Z), (0, 15.05, -.42), (.70, .36, .40)), .25)
    nose = _join(_ball((X, Y, Z), (0, 16.72, -.12), (.50, .32, .50)), _ball((X, Y, Z), (0, 17.3, -.25), (.26, .80, .38)), .15)
    if worn > .3:  # of Giza's a scar is left
        face = _less(face, _ball((X, Y, Z), (.05, 16.95, .06), (.62, .72, .62)), .14)
    else:
        face = _join(face, nose, .12)
    # behind the jaw the rock goes in under the cloth: the hollow there is always in shade
    face = _less(face, _ball((A, Y, Z), (2.75, 16.35, -4.15), (.95, 1.35, .85)), .12)
    ear = np.maximum(_ball((A, Y, Z), (2.42, 18.05, -3.95), (.46, .98, .62)), -_ball((A, Y, Z), (2.86, 18.12, -3.80), (.26, .62, .34)))
    f = np.minimum(_join(cloth, face, .12), ear)
    neck = np.maximum(_ring(X, Z, _curve(Y, (11.0, 4.9), (11.9, 4.15), (12.8, 3.85), (14.2, 3.75), (15.8, 3.9)), _curve(Y, (11.0, .3), (12.3, -.75), (13.2, -1.6), (14.2, -1.95), (15.5, -2.0)) - 3.1 * np.clip((A - 1.7) / 1.0, 0, 1) * np.clip((Y - 13.3) / 1.7, 0, 1),
                            _curve(Y, (11.0, -10.0), (12.2, -9.1), (13.4, -8.6), (15.0, -8.75), (15.8, -8.95)), 2.2), Y - 16)
    return f, neck


def body(X, Y, Z):
    A = np.abs(X)
    w = _curve(Z, (-60, 6.0), (-52, 6.6), (-42, 5.9), (-28, 5.0), (-14, 5.3), (-5, 5.9), (6, 5.6)) * (1 - .42 * np.clip((Y - 3) / 9.2, 0, 1.1) ** 2.2)
    top = _curve(Z, (-60, 9.0), (-54, 11.2), (-46, 12.0), (-30, 11.0), (-16, 10.9), (-8, 11.1), (2, 11.2))
    fore = _curve(Y, (0, 5.2), (4, 4.3), (7, 2.7), (9.5, .9), (11, -.4), (12.5, -1.4))
    trunk = np.maximum(A - w, np.maximum(Y - top, np.maximum(Z - fore + .045 * A ** 2, -58.5 - Z + .05 * A ** 2)))
    trunk = _join(trunk, _ball((A, Y, Z), (4.6, 3.9, -46.5), (4.5, 6.4, 10.5)), 1.4)  # the haunch
    trunk = _join(trunk, _ball((A, Y, Z), (4.0, 5.0, -4.0), (2.6, 5.2, 7.0)), 1.2)  # the shoulder
    paws = _box((A, Y, Z), (4.0, 1.6, 9.5), (2.15, 2.75, 10.4), 1.7)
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


MOST = 120_000  # triangles: a rock front twenty metres high that people look at from close by
BEDS = np.cumsum([2.6, 1.55, .70, 1.70, .85, 1.45, .60, 1.35, 1.75, .80, 1.30, 1.1, 1.2, 1.4])  # where each ends, metres above the paws' floor
EATEN = (.16, .46, .12, .40, .16, .52, .10, .30, .42, .14, .30, .18, .1, .1, .1)  # and how far back its soft half lies
FACED = .24  # courses of the small sawn blocks it was faced with, two thousand years ago and last in 1998 (viewer/src/oldstone.ts `faced`)
SPLITS = ((-9.5, .16), (-21.5, .42), (-31.0, .18), (-42.0, .26), (-51.5, .20))  # cracks through the body, and how deep the wind has opened them


def _beds(X, Y, Z):
    """How far the wind has eaten in. Each bed is hard above and soft below: from the ledge of the one beneath the face draws back within a hand or two, stays back, and comes out again under
    the hard half, whose edge is broken here and there. Level all the way round but for a small dip."""
    y = Y + .014 * Z + .05 * _noise(X / 7 + Z / 9, Y / 9, 5) + .05 * _noise(X / 1.1 + Z / 1.3, Y / 3, 6)
    k = np.searchsorted(BEDS, y)
    top = np.r_[BEDS, BEDS[-1] + 2][k]
    low = np.r_[0, BEDS][k]
    t = np.clip((y - low) / (top - low), 0, 1)
    along = X / 3.4 + Z / 4.6
    lip = .60 + .07 * _noise(along * 1.7, k * 3.1, 31)
    soft = np.clip(t / .30, 0, 1) * np.clip((lip - t) / .17, 0, 1)
    soft = soft * soft * (3 - 2 * soft)
    deep = np.array(EATEN)[np.minimum(k, len(EATEN) - 1)] * (.86 + .55 * _noise(along, k * 2.3 + .5, 13))
    out = deep * soft
    # thinner leaves inside each, a hand high, and lengths where the hard edge has broken off
    out = out + .075 * np.abs(_noise(y / .23 + 3, X / 9 + Z / 11, 11)) * (.5 + soft)
    gone = np.clip((_noise(along * 1.3 + 7, k * 1.9 + .5, 17) - .45) / .2, 0, 1) * (1 - soft)
    out = out + .22 * gone + .10 * _noise(X / 1.2 + Z / 1.4, Y / .9, 14) + .07 * _noise(X / .5 + Z / .6, Y / .45, 15) + .20 * _noise(along * .8, Y / 6, 19)
    for at, much in SPLITS:
        way = np.abs(Z - at - .35 * _noise(Y / 1.6, X / 5, 23) - .10 * X)
        out = out + much * np.clip(1 - way / .42, 0, 1) ** 1.5
    return out


def _clad(X, Y, Z):
    """Metres inside the masons' work: up to the shoulders' foot in front, high up the flanks behind them, its upper edge in steps of a block or three."""
    z = np.floor(Z / 1.1)
    high = _curve(Z, (-60, 5.6), (-46, 5.2), (-38, 6.4), (-29, 7.6), (-20, 7.2), (-13, 5.4), (-8, 4.4), (4, 4.1))
    return high + .9 * _noise(z * .61, np.sign(X) * 3.5, 21) + .35 * _noise(z * 2.3 + .5, np.sign(X) * 1.5, 22) - Y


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
                return np.maximum(_join(h + .10 * eat * np.clip((19 - Y) / 3 + .4, 0, 1), neck + .80 * eat - .22 * worn, .35), 12.35 - Y)
            trunk, laid = body(X, Y, Z)
            eat = _beds(X, Y, Z) * worn if worn else 0
            bare = np.clip(-_clad(X, Y, Z) / .12, 0, 1) if worn else 1
            _, neck = head(X, Y, Z, worn)
            f = _join(trunk + (eat - .22 * worn) * bare, np.where(Y > 10, neck + .80 * eat - .22 * worn, 9), .8)
            return np.maximum(_join(f, laid, .35), np.maximum(-.6 - Y, Y - 12.6))
        return f

    way = lambda *q: np.concatenate([np.arange(a, b - 1e-6, d * rough) for a, b, d in q] + [[q[-1][1]]])  # stretches from a to b in steps of d: finest where his face is
    side, down = ((-5.4, -2.6, .26), (-2.6, 2.6, .12), (2.6, 5.4, .26)), ((12.0, 14.4, .24), (14.4, 18.8, .12), (18.8, 20.7, .19))
    for which, axes, e in (("head", (way(*side), way(*down), way((-10.2, -5.0, .34), (-5.0, -1.4, .2), (-1.4, .6, .12))), .07), ("body", (way((-11.4, 11.4, .5)), way((-.9, 3.9, .34), (3.9, 12.7, .15)), way((-60.2, 6, .42), (6, 21, .8))), .09)):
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
            stones = ((l < t) | (_clad(*P.T) > 0)) & (worn > 0)
            tones, sizes = np.where(stones, clad, tone), np.where(stones, FACED, 5.1)
        if worn:  # what lies back under a ledge sees less of the sky
            back = np.clip((_beds(*P.T) - .08) / .35, 0, 1) * (sizes > 5.09)
            tones = [_shade(c, 1 - .20 * round(float(v) * 8) / 8) for c, v in zip(tones, back)]
        if which == "head":  # and so does what lies between the jaw and the cloth
            a = np.abs(P[:, 0])
            hid = np.clip((-3.0 - P[:, 2]) / 1.2, 0, 1) * np.clip((4.3 - a) / .5, 0, 1) * (N[:, 2] > -.5) * (P[:, 2] > -5.3) * np.clip((18.6 - y) / 1.2, 0, 1) * np.clip((y - 13.6) / 1, 0, 1)
            tones = [_shade(c, 1 - .46 * round(float(v) * 8) / 8) for c, v in zip(tones, hid)]
        # a triangle is all blocks or all rock: between a corner of the one and one of the other the page would draw stones of every size from the smaller to the larger
        torn = np.flatnonzero(np.ptp(sizes[T], axis=1) > 1)
        old, T = T[torn].ravel(), T.copy()
        T[torn] = len(P) + np.arange(len(old)).reshape(-1, 3)
        of = old.reshape(-1, 3)[np.arange(len(torn)), np.argmax(sizes[old].reshape(-1, 3), 1)].repeat(3)
        tones, sizes = np.r_[np.asarray(tones, object), np.asarray(tones, object)[of]], np.r_[sizes, sizes[of]]
        P, N, y = np.r_[P, P[old]], np.r_[N, N[old]], np.r_[y, y[old]]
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

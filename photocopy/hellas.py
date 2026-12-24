"""Greek temples as they stand today, whole or in ruins: the Parthenon, Paestum, Segesta, Agrigento, the Hephaisteion. Words of a place file (things.py).

A Doric temple is told by a few numbers, for its builders worked by rule: how thick a column is and how high, how many stand in front and along the side. All the rest, the
fifth of a column that its capital takes, the grooves of the frieze, one over each column and one between, the six pegs under each, follows from the thickness of the column
unless it is told. What the years did follows no rule, so it is told stone by stone: which column stands and how high, what it still carries, how much of a gable is left,
how high a wall is from end to end. Where a stone is chipped, and which of them are new, is made up.
"""

from __future__ import annotations

import math

import numpy as np

from .buildings import BLANK

CODE = -1.05e4  # in `foot` less this: which stone, and how far up it, so that the page draws its joints and its own wear (bridges.ts `pent`)
SIDES = {"front": (0, 1), "right": (1, 0), "back": (0, -1), "left": (-1, 0)}
STEP = math.tan(math.radians(13.5))  # how steep a gable is


def words(number, several, among, colour, size) -> dict:
    """What they must say, and what else they may."""
    from .earth import No

    def told(v):
        if not isinstance(v, str) or not 1 <= len(v) <= 40 or set(v) - set("0123456789W"):
            raise No("says of each column from left to right how much of it stands: W whole, 1 to 9 so many tenths, 0 nothing")
        return v

    def load(v):
        if not isinstance(v, str) or not 1 <= len(v) <= 40 or set(v) - set("0123"):
            raise No("says of each gap between two columns what lies over it: 0 nothing, 1 the beam, 2 the frieze on it, 3 the cornice too")
        return v

    def sides(each):
        def read(v):
            if not isinstance(v, dict) or not v or set(v) - set(SIDES):
                raise No("is a word for each of front, right, back and left")
            return {k: each(q) for k, q in v.items()}
        return read

    def tops(v):
        if not isinstance(v, list) or not 1 <= len(v) <= 60:
            raise No("is a list of heights in metres, from end to end")
        return [number(0, 60)(q) for q in v]

    share = several(number(0, 1), number(0, 1))
    at2 = several(number(-400, 400), number(-400, 400))
    at3 = several(number(-400, 400), number(-60, 850), number(-400, 400))
    lay = {"wide": size(4), "tall": size(30), "beam": number(0, 6), "worn": number(0, 3), "new": number(0, 1), "which": number(0, 99, True)}
    return {
        "peristyle": ({"size": several(size(150), size(200)), "columns": several(number(2, 20, True), number(2, 40, True)), "wide": lay["wide"], "tall": lay["tall"]},
                      {"at": at3, "steps": several(number(0, 12, True), number(.05, 1.5), number(.1, 1.5)), "corner": number(0, 5), "stands": sides(told), "load": sides(load), "gable": sides(share),
                       "beam": lay["beam"], "worn": lay["worn"], "new": lay["new"], "which": lay["which"]}),
        "colonnade": ({"from": at2, "to": at2, "columns": number(1, 60, True), "wide": lay["wide"], "tall": lay["tall"]},
                      {"foot": number(-60, 200), "stands": told, "load": load, "beam": lay["beam"], "worn": lay["worn"], "new": lay["new"], "which": lay["which"]}),
        "caryatid": ({"tall": size(12)}, {"at": at3, "knee": among("left", "right"), "worn": lay["worn"], "which": lay["which"]}),
        "oldwall": ({"from": at2, "to": at2, "thick": size(12), "tops": tops}, {"foot": number(-60, 200), "course": number(.1, 3), "worn": lay["worn"], "which": lay["which"]}),
    }


class Stones:
    """Stones one by one, each with its own number, colour and small faults."""

    def __init__(self, tone: str, seed: int, worn: float, new: float):
        self.rng, self.worn, self.new, self.tone, self.n = np.random.default_rng(4000 + seed), worn, new, tone, 0
        self.P, self.N, self.U, self.C, self.G, self.F, self.T = [], [], [], [], [], [], []

    def next(self) -> tuple[float, str]:
        """A stone's number, and its colour: as old as the rest, or cut to fill a gap, which stays whiter for a hundred years."""
        self.n = self.n % 880 + 1
        c = [int(self.tone[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        r = self.rng
        if r.random() < self.new:
            c = [v + (w - v) * .75 for v, w in zip(c, (.93, .925, .90))]
        k = 1 + r.normal(0, .022)
        warm = r.normal(0, .012)
        c = [min(max(v * k * w, 0), 1) for v, w in zip(c, (1 + warm, 1, 1 - 1.6 * warm))]
        return CODE - self.n, "#%02x%02x%02x" % tuple(round(v * 255) for v in c)

    def face(self, q, uv, levels, colour, size, normals=None):
        k = len(self.P)
        n = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0]))
        n = n / max(float(np.linalg.norm(n)), 1e-9)
        self.P.extend(q); self.N.extend(normals or [tuple(n)] * len(q)); self.U.extend(uv); self.C.extend([colour] * len(q)); self.G.extend([size] * len(q)); self.F.extend(levels)
        self.T.extend((k, k + i, k + i + 1) for i in range(1, len(q) - 1))

    def block(self, o, a, b, x, z, y, bump=1.0, up=(0.0, 0.0), open_="", cut=None):
        """A squared stone from x[0] to x[1] along `a` and z[0] to z[1] along `b`, between the heights y; `up` lifts its foot and its top at the end x[1] (a gable's). `open_`: the faces
        that nobody can see, near (at z[1]), far, left, right, top or bottom."""
        code, tone = cut or self.next()
        s = min(.018 * self.worn * bump, .1 * abs(y[1] - y[0]))
        j = self.rng.normal(0, s, (8, 3)).clip(-2 * s, 2 * s)
        c = []
        for i in range(8):
            u, v, w = x[i & 1], z[(i >> 1) & 1], y[i >> 2] + (up[i >> 2] if i & 1 else 0)
            c.append((o[0] + a[0] * u + b[0] * v + j[i, 0], w + j[i, 1] * .5, o[1] + a[1] * u + b[1] * v + j[i, 2]))
        over = a[0] * b[1] - a[1] * b[0] < 0
        h = max(abs(y[1] - y[0]), .05)
        size = min(h, 2.45)
        X, Z = x[1] - x[0], z[1] - z[0]
        for name, q, w in (("f", (0, 1, 5, 4), X), ("n", (3, 2, 6, 7), X), ("l", (2, 0, 4, 6), Z), ("r", (1, 3, 7, 5), Z)):
            if name in open_:
                continue
            q = q if over else (q[1], q[0], q[3], q[2])
            self.face([c[i] for i in q], [(0, y[0]), (w, y[0]), (w, y[1]), (0, y[1])], [code, code, code - .999, code - .999], tone, size)
        for name, q in (("t", (4, 5, 7, 6)), ("b", (0, 2, 3, 1))):
            if name in open_:
                continue
            q = q if over else q[::-1]
            self.face([c[i] for i in q], [(0, 0)] * 4, [code - .5] * 4, tone, size)

    def into(self, M):
        from .pyramid import into
        into(M, self.P, self.N, self.U, self.C, self.G, self.F, self.T)


def _shaft(S: Stones, c, y0, r, tall, whole, lobes=20):
    """A fluted shaft in drums, a little fuller than a straight line, up to `whole` of its height; the fillets are chipped, more near the ground where people pass."""
    drums = max(3, round(tall / 1.0))
    Y = np.linspace(0, 1, drums + 1)
    Y[1:-1] += S.rng.uniform(-.018, .018, drums - 1)
    turn = S.rng.uniform(0, math.tau)
    R = lambda t: r * (1 - .222 * t + .035 * math.sin(math.pi * min(t * 1.1, 1)))
    A = turn + np.arange(2 * lobes + 1) * math.pi / lobes
    lean = math.radians(40)
    last = 0
    for i in range(drums):
        t0, t1 = float(Y[i]), float(Y[i + 1])
        if t0 >= whole - .02:
            break
        ragged = t1 > whole + .02 or (whole < .99 and i + 1 < drums and Y[i + 1] >= whole - .02)
        t1 = min(t1, whole)
        code, tone = S.next()
        off = S.rng.normal(0, .006 * S.worn, 2)
        chip = np.where(S.rng.random(lobes) < (.10 + .16 * (i == 0)) * S.worn, S.rng.uniform(.012, .05, lobes), S.rng.uniform(0, .008, lobes)) * S.worn
        top = S.rng.uniform(-.35, .12, lobes) * (t1 - t0) * tall * .5 if ragged else np.zeros(lobes)
        ring = []
        for t, lift in ((t0, 0), (t1, 1)):
            rr, row = R(t), []
            for k in range(2 * lobes + 1):
                m = (k // 2) % lobes
                d = rr - (chip[m] if k % 2 == 0 else .085 * rr)
                row.append((c[0] + off[0] + math.cos(A[k]) * d, y0 + t * tall + lift * top[m], c[1] + off[1] + math.sin(A[k]) * d))
            ring.append(row)
        h = max((t1 - t0) * tall, .1)
        for k in range(2 * lobes):
            e = -lean if k % 2 == 0 else lean  # the groove is a shallow curve: at its edges it turns away from the sharp fillet
            n0 = (math.cos(A[k] - (e if k % 2 == 0 else 0)), 0, math.sin(A[k] - (e if k % 2 == 0 else 0)))
            n1 = (math.cos(A[k + 1] - (e if k % 2 else 0)), 0, math.sin(A[k + 1] - (e if k % 2 else 0)))
            q = [ring[0][k + 1], ring[0][k], ring[1][k], ring[1][k + 1]]
            u0, u1 = A[k] * r, A[k + 1] * r
            S.face(q, [(u1, t0 * tall), (u0, t0 * tall), (u0, t1 * tall), (u1, t1 * tall)], [code, code, code - .999, code - .999], tone, h, [n1, n0, n0, n1])
        last = t1
        if ragged or (whole < .99 and t1 >= whole - .02):
            top_ = ring[1][:-1:2]
            S.face(top_[::-1], [(0, 0)] * len(top_), [code - .5] * len(top_), tone, h)
            break
    return R(last)


def _capital(S: Stones, c, a, b, y0, r, h):
    """Rings cut round the neck, a cushion that swells out, and a square slab on it."""
    code, tone = S.next()
    slab = .40 * h
    line = [(r * .97, 0), (r * 1.03, .15 * h), (r * 1.20, .32 * h), (r * 1.34, .50 * h), (r * 1.30, h - slab)]
    n = 20
    A = np.arange(n + 1) * math.tau / n
    for (r0, z0), (r1, z1) in zip(line, line[1:]):
        lean = math.atan2(-(r1 - r0), z1 - z0)
        for k in range(n):
            f = lambda t: (math.cos(t) * math.cos(lean), math.sin(lean), math.sin(t) * math.cos(lean))
            p = lambda t, r_, z_: (c[0] + math.cos(t) * r_, y0 + z_, c[1] + math.sin(t) * r_)
            S.face([p(A[k + 1], r0, z0), p(A[k], r0, z0), p(A[k], r1, z1), p(A[k + 1], r1, z1)], [(A[k + 1] * r, z0), (A[k] * r, z0), (A[k] * r, z1), (A[k + 1] * r, z1)],
                   [code - .3 - .5 * z0 / h] * 2 + [code - .3 - .5 * z1 / h] * 2, tone, h, [f(A[k + 1]), f(A[k]), f(A[k]), f(A[k + 1])])
    k = r * 1.375
    S.block(c, a, b, (-k, k), (-k, k), (y0 + h - slab, y0 + h), cut=(code, tone))


def _row(S: Stones, axes, o, a, b, y0, D, tall, stands, load, beam, ends=(0.0, 0.0), skip=()):
    """Columns at `axes` metres along `a` from `o`, and what they carry; `b` points out. `ends`: how far the beam runs on past the first and the last axis."""
    cap = .45 * D
    n = len(axes)
    stands = (stands or "W" * n).ljust(n, "0")[:n]
    load = (load or ("3" * (n - 1))).ljust(max(n - 1, 0), "0")[:max(n - 1, 0)]
    for i, u in enumerate(axes):
        if i in skip or stands[i] == "0":
            continue
        c = (o[0] + a[0] * u, o[1] + a[1] * u)
        if stands[i] == "W":
            r = _shaft(S, c, y0, D / 2, tall - cap, 1.0)
            _capital(S, c, a, b, y0 + tall - cap, r, cap)
        else:
            _shaft(S, c, y0, D / 2, tall - cap, int(stands[i]) / 10)
    if not beam:
        return
    # in metres of a Parthenon beam 3.3 high over a column 1.905 thick: the beam itself, the frieze, the cornice
    arch, frieze = .41 * beam, .41 * beam
    deep, t = .47 * D, beam / 3.3
    y1, y2, y3 = y0 + tall, y0 + tall + arch, y0 + tall + arch + frieze
    for i, k in enumerate(load):
        k = int(k)
        if not k:
            continue
        x0 = axes[i] - (ends[0] if i == 0 else 0)
        x1 = axes[i + 1] + (ends[1] if i == n - 2 else 0)
        free = lambda j: not 0 <= j < n - 1 or int(load[j]) < k
        S.block(o, a, b, (x0, x1), (-deep, deep), (y1, y2 - .11 * t))
        S.block(o, a, b, (x0, x1), (-deep, deep + .06 * t), (y2 - .11 * t, y2))
        # the grooved slabs stand one over each column and one between; the last of a side at its very corner
        w = .444 * D
        spots = [axes[i] if i else x0 + w / 2, None, axes[i + 1] if i < n - 2 else x1 - w / 2]
        spots[1] = (spots[0] + spots[2]) / 2
        own = spots[:2] + (spots[2:] if free(i + 1) or i == n - 2 else [])
        for u in own:
            S.block(o, a, b, (u - w / 2, u + w / 2), (deep, deep + .05 * t), (y2 - .20 * t, y2 - .11 * t), open_="f")
            for q in range(6):
                v = u + w * ((q + .5) / 6 - .5)
                S.block(o, a, b, (v - .035 * t, v + .035 * t), (deep, deep + .045 * t), (y2 - .25 * t, y2 - .20 * t), open_="ftb", bump=.3)
        if k < 2:
            continue
        S.block(o, a, b, (x0, x1), (-deep, deep - .06 * t), (y2, y3))
        for u in own:
            _grooved(S, o, a, b, u, w, deep - .06 * t, .10 * t, y2, y3)
        if k < 3:
            continue
        m = max(1, round((x1 - x0) / (1.13 * D)))
        cut = np.linspace(x0, x1, m + 1)
        for q in range(m):
            lost = S.rng.random() < .10 * S.worn and 0 < i < n - 2
            out = deep + (.62 if not lost else S.rng.uniform(.05, .35)) * t
            S.block(o, a, b, (cut[q], cut[q + 1]), (-deep, deep + .10 * t), (y3, y3 + .16 * t))
            S.block(o, a, b, (cut[q], cut[q + 1]), (-deep * .4, out), (y3 + .16 * t, y3 + .58 * t))
            if not lost:
                u = (cut[q] + cut[q + 1]) / 2
                S.block(o, a, b, (u - w / 2, u + w / 2), (deep + .12 * t, out - .05 * t), (y3 + .10 * t, y3 + .16 * t), open_="t", bump=.3)


def _grooved(S: Stones, o, a, b, u, w, z, proud, y0, y1):
    """A slab with two grooves down it and half of one at each edge, and a plain band along its top."""
    code, tone = S.next()
    top = y1 - .10 * (y1 - y0)
    e = [-.5, -.42, -.24, -.165, -.09, .09, .165, .24, .42, .5]
    d = [.25, 1, 1, .2, 1, 1, .2, 1, 1, .25]
    over = a[0] * b[1] - a[1] * b[0] < 0
    pt = lambda k, y: (o[0] + a[0] * (u + e[k] * w) + b[0] * (z + d[k] * proud), y, o[1] + a[1] * (u + e[k] * w) + b[1] * (z + d[k] * proud))
    for k in range(9):
        q = [pt(k, y0), pt(k + 1, y0), pt(k + 1, top), pt(k, top)]
        # seen from outside `a` runs to the right when a x b points down
        S.face(q if not over else [q[1], q[0], q[3], q[2]], [((e[i] * w), y) for i, y in ((k, y0), (k + 1, y0), (k + 1, top), (k, top))], [code, code, code - .9, code - .9], tone, min(y1 - y0, 2.45))
    S.block(o, a, b, (u - w / 2, u + w / 2), (z, z + proud * 1.12), (top, y1), cut=(code, tone), open_="f")


def _gable(S: Stones, o, a, b, x0, x1, deep, t, y, left, right):
    """What is left of the triangle over a front: from each corner the sloping cornice as far as it still lies, and the wall under it."""
    long = x1 - x0
    for end, share in ((0, left), (1, right)):
        run = min(share, .5 if left + right >= .999 else 1) * long
        if left + right >= .999:
            run = long / 2
        if run < .5:
            continue
        m = max(1, round(run / (1.5 * t)))
        for q in range(m):
            p, r = q * run / m, (q + 1) * run / m
            lo, hi = y + .02 + p * STEP, y + .02 + r * STEP
            rise = hi - lo
            thick = .46 * t
            X = (x0 + p, x0 + r) if end == 0 else (x1 - r, x1 - p)
            lift, foot = (rise, rise) if end == 0 else (-rise, -rise), lo if end == 0 else hi
            S.block(o, a, b, X, (-deep * .2, deep + .66 * t), (foot, foot + thick), up=lift)
            S.block(o, a, b, X, (-deep * .2, deep + .78 * t), (foot + thick, foot + thick + .14 * t), up=lift)
            if lo - y > .25:  # the wall behind the figures
                S.block(o, a, b, X, (-deep * .45, -deep * .1), (y, foot), up=(0, lift[0]), open_="tb")
        if left + right < .999:  # past the break a few of its stones still lie in their courses, lower and lower
            for q in range(4):
                p = run + q * 1.5 * t
                h = max(0, run * STEP * (1 - .3 * (q + S.rng.uniform(0, .7))))
                h = round(h / (.55 * t)) * .55 * t
                if h > .3:
                    X = (x0 + p, x0 + p + 1.5 * t) if end == 0 else (x1 - p - 1.5 * t, x1 - p)
                    S.block(o, a, b, X, (-deep * .5, -deep * .05), (y, y + h))


def _crepis(S: Stones, at, W, L, n, rise, tread):
    """The steps all round and the floor on them."""
    for i in range(n):
        k = (n - 1 - i) * tread
        w, l, y = W / 2 + k, L / 2 + k, at[1] + i * rise
        for (dx, dz), long, far in (((0, 1), w, l), ((1, 0), l, w), ((0, -1), w, l), ((-1, 0), l, w)):
            a = (dz, -dx)
            m = max(1, round(2 * long / 1.45))
            cut = np.linspace(-long, long, m + 1)
            cut[1:-1] += S.rng.uniform(-.12, .12, m - 1)
            for q in range(m):
                chip = S.rng.uniform(0, .10) * S.worn if S.rng.random() < .22 else 0
                S.block((at[0] + dx * far, at[2] + dz * far), a, (dx, dz), (cut[q], cut[q + 1]), (-tread - .5, -chip * .5), (y, y + rise - chip * .15), open_="fblr" if m > 2 else "fb", bump=.6)
    y = at[1] + n * rise - .015
    w, l = W / 2 - .45, L / 2 - .45
    q = [(at[0] - w, y, at[2] - l), (at[0] - w, y, at[2] + l), (at[0] + w, y, at[2] + l), (at[0] + w, y, at[2] - l)]
    S.face(q, [(0, 0)] * 4, [CODE - .5] * 4, S.tone, 4.0)


def _wall(S: Stones, p: dict):
    """A wall of long squared blocks whose top has come down in steps."""
    a, b = (np.array(p[k], float) for k in ("from", "to"))
    way = (b - a) / max(float(np.linalg.norm(b - a)), 1e-6)
    long, thick, foot, course = float(np.linalg.norm(b - a)), float(p["thick"]), float(p.get("foot", 0)), float(p.get("course", .52))
    out = (way[1], -way[0])
    m = max(1, round(long / (2.4 * course)))
    s = np.linspace(0, 1, m + 1)
    tops = np.interp((s[:-1] + s[1:]) / 2, np.linspace(0, 1, len(p["tops"])), p["tops"])
    rows = np.maximum(np.rint((tops + S.rng.normal(0, .35 * course * S.worn, m)) / course), 0).astype(int)
    H = np.concatenate([[0], rows, [0]])
    size = min(course, 2.45) + 2.5  # two and a half more: its upright joints are drawn too
    at = lambda u, v, y: (a[0] + way[0] * u + out[0] * v, foot + y, a[1] + way[1] * u + out[1] * v)
    code = CODE - 1
    for i in range(m):
        u0, u1, h = s[i] * long, s[i + 1] * long, int(rows[i])
        if not h:
            continue
        for v in (-thick / 2, thick / 2):
            q = [at(u0, v, 0), at(u1, v, 0), at(u1, v, h * course), at(u0, v, h * course)]
            uv, F = [(u0, 0), (u1, 0), (u1, h * course), (u0, h * course)], [code, code, code - h + .001, code - h + .001]
            q, uv = (q, uv) if v > 0 else ([q[1], q[0], q[3], q[2]], [uv[1], uv[0], uv[3], uv[2]])
            S.face(q[::-1], uv[::-1], F[::-1], S.tone, size)
        S.face([at(u0, -thick / 2, h * course), at(u1, -thick / 2, h * course), at(u1, thick / 2, h * course), at(u0, thick / 2, h * course)], [(0, 0)] * 4, [code - .5] * 4, S.tone, size)
        for less, u, side in ((int(H[i]), u0, 0), (int(H[i + 2]), u1, 1)):
            if less < h:
                q = [at(u, -thick / 2, less * course), at(u, thick / 2, less * course), at(u, thick / 2, h * course), at(u, -thick / 2, h * course)]
                uv, F = [(0, less * course), (thick, less * course), (thick, h * course), (0, h * course)], [code - less, code - less, code - h + .001, code - h + .001]
                S.face(q if side else [q[1], q[0], q[3], q[2]], uv if side else [uv[1], uv[0], uv[3], uv[2]], F, S.tone, size)


# A woman in a long belted dress who carries a roof on her head: heights and half widths, across and deep, in parts of her whole height, how deep the folds are, and how far forward
MAID = ((.030, .132, .108, .016, 0), (.10, .124, .104, .015, 0), (.24, .118, .102, .014, .004), (.36, .116, .100, .013, .006), (.455, .118, .098, .010, 0), (.462, .127, .106, .006, 0), (.53, .122, .100, .006, 0),
        (.565, .102, .080, .004, 0), (.61, .108, .086, .003, .006), (.665, .114, .094, .002, .010), (.705, .124, .078, .002, 0), (.735, .118, .062, .001, -.004), (.752, .060, .050, 0, -.006), (.775, .050, .056, 0, -.010),
        (.795, .048, .056, 0, -.008), (.803, .043, .058, 0, .004), (.835, .053, .062, 0, .001), (.868, .057, .062, 0, -.002), (.900, .046, .054, 0, -.002), (.912, .056, .058, 0, 0), (.930, .078, .078, 0, 0), (.948, .096, .096, 0, 0))


def _maid(S: Stones, p: dict):
    """One of the six of the Erechtheion's porch, for no other temple in Greece has them standing: one knee bent under the cloth, the folds before the other straight as a column's grooves,
    a plait down her back, her arms lost below the elbow, and on her head a cushion and a slab."""
    at, H = [float(v) for v in p.get("at", (0, 0, 0))], float(p["tall"])
    code, tone = S.next()
    side = 1 if p.get("knee", "left") == "right" else -1
    n = 48
    A = np.arange(n + 1) * math.tau / n  # from her right, x, round by the front, z
    G = np.zeros((len(MAID), n + 1, 3))
    for i, (y, a, b, fold, fore) in enumerate(MAID):
        bent = max(0, 1 - abs(y - .30) / .17)  # the bent knee smooths the cloth over it
        near = np.clip(1 - np.abs((A - math.pi / 2 + side * .55 + math.pi) % math.tau - math.pi) / .75, 0, 1) * bent
        r = 1 + (fold / a) * np.cos(A * 20 + .7 * np.sin(A * 3 + y * 2)) * (1 - near) + .26 * near
        hair = np.clip(1 - np.abs((A + math.pi / 2 + math.pi) % math.tau - math.pi) / .6, 0, 1) * (.035 if .64 < y < .90 else 0)  # the plait
        G[i] = np.column_stack([at[0] + np.cos(A) * a * r * H, np.full(n + 1, at[1] + y * H), at[2] + (np.sin(A) * (b * r + hair) + fore) * H])
    _sheet(S, G, code, tone)
    for k in (-1, 1):  # what is left of the arms
        B, m = [], 10
        for y, r, out in ((.715, .030, .118), (.68, .034, .130), (.61, .029, .134), (.575, .026, .134), (.572, .002, .134)):
            t = np.arange(m + 1) * math.tau / m
            B.append(np.column_stack([at[0] + (k * out + np.cos(t) * r) * H, np.full(m + 1, at[1] + y * H), at[2] + np.sin(t) * r * H]))
        _sheet(S, np.array(B[::-1]), code, tone)
    x, z = (1.0, 0.0), (0.0, 1.0)
    S.block((at[0], at[2]), x, z, (-.15 * H, .15 * H), (-.13 * H, .13 * H), (at[1], at[1] + .031 * H), cut=(code, tone), bump=.3)
    S.block((at[0], at[2]), x, z, (-.125 * H, .125 * H), (-.125 * H, .125 * H), (at[1] + .948 * H, at[1] + H), cut=(code, tone), bump=.3)


def _sheet(S: Stones, G: np.ndarray, code: float, tone: str):
    """A closed skin through rings of points, from the bottom up, each ring running from x to z, smooth over its edges."""
    around = np.concatenate([G[:, -2:-1], G, G[:, 1:2]], 1)
    du, dv = around[:, 2:] - around[:, :-2], np.gradient(G, axis=0)
    N = np.cross(dv, du)
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    long = np.arange(G.shape[1]) * .05
    for i in range(len(G) - 1):
        for k in range(G.shape[1] - 1):
            c = ((i, k + 1), (i, k), (i + 1, k), (i + 1, k + 1))
            S.face([tuple(G[q]) for q in c], [(long[q[1]], G[q][1]) for q in c], [code - .5] * 4, tone, 2.4, [tuple(N[q]) for q in c])


def build(M, p: dict) -> tuple[float, float]:
    """Into the kit, in the axes of the thing; and the spot a `turn` goes round."""
    S = Stones(M.wear[BLANK][1], int(p.get("which", 0)), float(p.get("worn", 1)), float(p.get("new", .06)))
    if p["is"] == "caryatid":
        _maid(S, p)
        S.into(M)
        return tuple(p.get("at", (0, 0, 0)))[::2]
    if p["is"] == "oldwall":
        _wall(S, p)
        S.into(M)
        return tuple((np.array(p["from"], float) + p["to"]) / 2)
    D, tall = float(p["wide"]), float(p["tall"])
    beam = float(p.get("beam", 1.73 * D))
    if p["is"] == "colonnade":
        f, t = np.array(p["from"], float), np.array(p["to"], float)
        n = int(p["columns"])
        a = (t - f) / max(float(np.linalg.norm(t - f)), 1e-6) if n > 1 else np.array([1.0, 0.0])
        _row(S, list(np.linspace(0, float(np.linalg.norm(t - f)), n)), tuple(f), tuple(a), (-float(a[1]), float(a[0])), float(p.get("foot", 0)), D, tall, p.get("stands"), p.get("load"), beam, (.47 * D, .47 * D))
        S.into(M)
        return tuple((f + t) / 2)
    at = tuple(float(v) for v in p.get("at", (0, 0, 0)))
    W, L = (float(v) for v in p["size"])
    n, rise, tread = p.get("steps", (3, .27 * D, .37 * D))
    if n:
        _crepis(S, at, W, L, int(n), float(rise), float(tread))
    y0 = at[1] + int(n) * float(rise)
    inset = .53 * D
    across, along = (int(v) for v in p["columns"])
    tight = float(p.get("corner", .325 * D))  # the last gap of a row is narrower, so that the grooved slab can stand at the corner
    for name, (dx, dz) in SIDES.items():
        front = dx == 0
        long, far, count = (W, L, across) if front else (L, W, along)
        span = long - 2 * inset
        gap = (span + 2 * tight) / (count - 1) if count > 2 else span
        axes = [0.0] + [gap * i - tight for i in range(1, count - 1)] + [span]
        a, o = (dz, -dx), (at[0] + dx * (far / 2 - inset), at[2] + dz * (far / 2 - inset))
        o = (o[0] - a[0] * span / 2, o[1] - a[1] * span / 2)
        _row(S, axes, o, a, (dx, dz), y0, D, tall, p.get("stands", {}).get(name), p.get("load", {}).get(name), beam, (.47 * D, .47 * D) if front else (-.47 * D, -.47 * D), () if front else (0, count - 1))
        if front and name in p.get("gable", {"front": 1, "back": 1}):
            left, right = p.get("gable", {}).get(name, (.5, .5))
            _gable(S, o, a, (dx, dz), -.47 * D - .6 * beam / 3.3, span + .47 * D + .6 * beam / 3.3, .47 * D, beam / 3.3, y0 + tall + beam * .82 + .58 * beam / 3.3, float(left), float(right))
    S.into(M)
    return at[0], at[2]

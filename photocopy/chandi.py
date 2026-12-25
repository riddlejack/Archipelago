"""The old temples of Java: Borobudur, Prambanan, Sewu, Plaosan, wherever the map has their outlines. Two words of a place file (things.py), and a rule that needs none.

`mandala` is Borobudur's kind: a hill cased in stone. Five square terraces, each stepped back twice towards its corners, each with a wall that carries reliefs and a parapet full of
niches where a Buddha sits; on them three round ones with 72 bells of pierced stone, and in the middle one great closed bell. `candi` is Prambanan's kind: a cross-shaped house of
stone on a platform, under a roof of five tiers that draw in like a fir tree, each beset with ribbed knobs.

The map draws Borobudur ring by ring with the height of each, and `take` builds on those; where it has only the outline, its known measures stand in. Of the others it knows the
outline and nothing else, and their height follows from their width as at Prambanan's three, which were measured (47 m over 34, 33 over 20, 22 over 13).
Everything is of andesite, sawn a hand high and laid without mortar, dark with a thousand years of rain.
"""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import kit as K
from .slot import _shade

LANDS, ISLAND = {"ID"}, (105.0, -8.9, 114.45, -5.8)
NAME = re.compile(r"(?i)\b(candi|tjandi|chandi|borobudur|prambanan)\b")
GREAT = re.compile(r"(?i)\bborobudur\b")
STONE, COURSE = "#6f6a61", .23
LAVA = -1.02e4  # what the page reads on such stone (bridges.ts): gray and full of pores, and dry at its foot
MOST = 290_000  # triangles: 432 Buddhas in their niches and 72 pierced bells, in one word
SIDES = {"front": (0, 1), "right": (1, 0), "back": (0, -1), "left": (-1, 0)}
RINGS = ((62.5, 0, 4), (49, 4, 7), (45, 7, 11), (41.2, 11, 14), (37.5, 14, 17), (30.8, 17, 20), (25.7, 20, 22), (19.8, 22, 24), (13.4, 24, 26), (8.9, 26, 34.5))  # half how wide, its foot, its top: Borobudur's, from the map
BELLS = (32, 24, 16)
STEPPED = ((1, .27), (.935, .61), (.87, .87), (.61, .935), (.27, 1))  # the corners that jut, in a quarter of Borobudur's plan, as shares of half its width
CROSS = ((1, .36), (.80, .80), (.36, 1))


def words(number, several, among, colour, size) -> dict:
    at = several(number(-400, 400), number(-60, 850), number(-400, 400))
    side = lambda v: [among(*SIDES)(s) for s in v] if isinstance(v, list) and 1 <= len(v) <= 4 else among(*SIDES)(v)

    def rings(v):
        from .earth import No
        if not isinstance(v, list) or not 4 <= len(v) <= 12:
            raise No("is a list of 4 to 12 of [half how wide, its foot, its top], from the outermost in; the last is the great bell, and the three before it are round")
        return [several(size(200), number(0, 80), number(0, 90))(q) for q in v]
    return {"mandala": ({"rings": rings}, {"at": at}), "candi": ({"size": several(size(90), size(90)), "tall": size(90)}, {"at": at, "stairs": side})}


class _Heap:
    """Faces, and stones shaped once and set down many times."""

    def __init__(self):
        self.P, self.N, self.U, self.C, self.S, self.T, self.n = [], [], [], [], [], [], 0

    def quad(self, q, to, tone=0, stuff=K.LICHEN, uv=None):
        """Four corners in a row round it, or three; `to`: a way it has to look."""
        q = np.asarray(q, float)
        n = np.cross(q[1] - q[0], q[2] - q[0])
        if n @ n < 1e-14:
            n = np.cross(q[2] - q[0], q[-1] - q[0])
        if n @ np.asarray(to, float) < 0:
            q, n, uv = q[::-1], -n, None if uv is None else uv[::-1]
        n = n / max(float(np.linalg.norm(n)), 1e-9)
        if uv is None:  # metres along and up
            a = np.array([n[2], 0, -n[0]]) if abs(n[1]) < .9 else np.array([1.0, 0, 0])
            a /= max(float(np.linalg.norm(a)), 1e-9)
            uv = np.column_stack([q @ a, q[:, 1] if abs(n[1]) < .9 else q[:, 2]])
        self._add(q, np.repeat(n[None], len(q), 0), np.asarray(uv, float), np.full(len(q), tone), np.full(len(q), stuff), [(0, i, i + 1) for i in range(1, len(q) - 1)])

    def _add(self, P, N, U, C, S, T):
        self.P.append(P); self.N.append(N); self.U.append(U); self.C.append(C); self.S.append(S); self.T.append(np.asarray(T, int).reshape(-1, 3) + self.n)
        self.n += len(P)

    def box(self, w, h, d, at=(0, 0, 0), tone=0, top=1.0, skip="under", stuff=K.LICHEN):
        """`at`: the middle of its foot; `top`: how much of its foot its head is."""
        x, y, z = at
        c = [np.array([[-w, -d], [w, -d], [w, d], [-w, d]]) * k / 2 for k in (1, top)]
        lo, hi = (np.column_stack([x + q[:, 0], np.full(4, y + e), z + q[:, 1]]) for q, e in zip(c, (0, h)))
        for i, name in enumerate(("back", "right", "front", "left")):
            if name not in skip:
                j = (i + 1) % 4
                self.quad([lo[i], lo[j], hi[j], hi[i]], (lo[i] + lo[j]) / 2 - (x, y, z) - (0, (lo[i][1] + lo[j][1]) / 2 - y, 0), tone, stuff)
        if "top" not in skip:
            self.quad(hi, (0, 1, 0), tone)
        if "under" not in skip:
            self.quad(lo, (0, -1, 0), tone)

    def turned(self, line, n, tone=0, at=(0, 0, 0), smooth=True, cap=True, by=0.0):
        """A profile (radius, height) from below upwards carried round an upright axis."""
        t = np.linspace(0, math.tau, n + 1) + by
        for (r0, y0), (r1, y1) in zip(line, line[1:]):
            long = math.hypot(r1 - r0, y1 - y0)
            if long < 1e-6:
                continue
            nr, ny = (y1 - y0) / long, (r0 - r1) / long
            if smooth:
                P = np.concatenate([np.column_stack([r * np.sin(t), np.full(n + 1, y), r * np.cos(t)]) for r, y in ((r0, y0), (r1, y1))]) + at
                N = np.tile(np.column_stack([nr * np.sin(t), np.full(n + 1, ny), nr * np.cos(t)]), (2, 1))
                far = max(r0, r1)
                U = np.concatenate([np.column_stack([t * far, np.full(n + 1, y)]) for y in (y0, y0 + long)])
                i = np.arange(n)
                T = np.concatenate([np.column_stack([i, i + 1, i + n + 2]), np.column_stack([i, i + n + 2, i + n + 1])] if min(r0, r1) > 1e-6 else [np.column_stack([i, i + 1, i + n + 2])] if r0 > r1 else [np.column_stack([i, i + n + 2, i + n + 1])])
                self._add(P, N, U, np.full(len(P), tone), np.full(len(P), K.LICHEN), T)
            else:
                for a, b in zip(t, t[1:]):
                    q = [(r0 * math.sin(a), y0, r0 * math.cos(a)), (r0 * math.sin(b), y0, r0 * math.cos(b)), (r1 * math.sin(b), y1, r1 * math.cos(b)), (r1 * math.sin(a), y1, r1 * math.cos(a))]
                    self.quad(np.asarray(q) + at, (nr * math.sin((a + b) / 2), ny, nr * math.cos((a + b) / 2)), tone)
        if cap and line[-1][0] > .02:
            r, y = line[-1]
            self.quad(np.column_stack([r * np.sin(t[:-1]), np.full(n, y), r * np.cos(t[:-1])]) + at, (0, 1, 0), tone)

    def done(self):
        for k in "PNUCST":
            setattr(self, k, [np.concatenate(getattr(self, k))] if getattr(self, k) else [])
        return self

    def set(self, one: "_Heap", spots, turns, scales=None, tones=0):
        """The same stones at many spots, each turned so that their front (+z) looks along a bearing in radians."""
        if not len(spots):
            return
        one = one.done()
        X, t = np.asarray(spots, float), np.asarray(turns, float)
        k = np.ones(len(X)) if scales is None else np.asarray(scales, float)
        c, s = np.cos(t)[:, None], np.sin(t)[:, None]
        spin = lambda V: np.stack([V[None, :, 0] * c + V[None, :, 2] * s, np.broadcast_to(V[None, :, 1], (len(X), len(V))), -V[None, :, 0] * s + V[None, :, 2] * c], -1)
        m, P = len(one.P[0]), spin(one.P[0]) * k[:, None, None] + X[:, None]
        T = (one.T[0][None] + (np.arange(len(X)) * m)[:, None, None]).reshape(-1, 3)
        C = (one.C[0][None] + np.broadcast_to(np.asarray(tones), len(X))[:, None]).ravel()
        U = (one.U[0][None] * k[:, None, None] + np.column_stack([np.arange(len(X)) * 1.37, X[:, 1]])[:, None]).reshape(-1, 2)
        self._add(P.reshape(-1, 3), spin(one.N[0]).reshape(-1, 3), U, C, np.tile(one.S[0], len(X)), T)

    def into(self, M, at, palette) -> None:
        from .buildings import BLANK
        P, N, U, C, S, T = (np.concatenate(getattr(self, k)) for k in "PNUCST")
        P, first = P + np.asarray(at, float), len(M.P)
        M.P += [tuple(q) for q in P.tolist()]; M.N += [tuple(q) for q in N.tolist()]; M.U += [tuple(q) for q in U.tolist()]
        M.S += S.tolist(); M.C += [palette[int(np.clip(c, 0, len(palette) - 1))] for c in C]
        M.G += [COURSE] * len(P); M.F += [LAVA] * len(P); M.K += [BLANK] * len(P); M.R += [0] * len(P)
        M.T += [tuple(q) for q in (T + first).tolist()]


# tones: 0-3 stones from pale to dark, 4 what lies in shadow, 5 the dark inside of a bell, 6 newer blocks, 7 the statues
def _palette(tone: str) -> list[str]:
    return [_shade(tone, k) for k in (1.12, 1.0, .88, .74, .42, .10, 1.42, .92)]


def _plan(half: float, deep: float, corners) -> tuple[np.ndarray, np.ndarray]:
    """The corners of such a plan going round it, those that jut and those between, and which way each moves when the whole grows by a metre on every side."""
    c = []
    for i, (u, v) in enumerate(corners):
        c += [(u, v)] + ([(corners[i + 1][0], v)] if i + 1 < len(corners) else [])
    c = np.array(c, float)
    out = []
    for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
        q = c * (a, b)
        out.append(q if a * b > 0 else q[::-1])
    q = np.concatenate(out)
    before, after = np.roll(q, 1, 0) - q, np.roll(q, -1, 0) - q
    n = lambda d: np.column_stack([d[:, 1], -d[:, 0]]) / np.linalg.norm(d, axis=1)[:, None]
    grow = n(after) + n(-before)
    return q * (half, deep), grow


def _swept(H: _Heap, plan, line, tone=0, gap=0.0, at=(0.0, 0.0), stuff=None):
    """A profile of (how far out, height) from below upwards round a plan; `gap`: half how wide an opening is left in the middle of each side. `stuff` {row: its stuff}."""
    q, grow = plan
    n = len(q)
    for i in range(n):
        j = (i + 1) % n
        way = q[j] - q[i]
        long = float(np.linalg.norm(way))
        to = np.array([way[1], 0, -way[0]]) / long
        cut = [(0.0, 1.0)]
        mid = (q[i] + q[j]) / 2
        if gap and min(abs(mid)) < .05 and long > 2 * gap:
            cut = [(0.0, .5 - gap / long), (.5 + gap / long, 1.0)]
        for a, b in cut:
            for row, ((o0, y0), (o1, y1)) in enumerate(zip(line, line[1:])):
                p = lambda t, o: q[i] * (1 - t) + q[j] * t + (grow[i] * (1 - t) + grow[j] * t if len(cut) == 1 else (grow[i] if t < a + 1e-6 and a == 0 else grow[j] if b == 1 and t > b - 1e-6 else np.array([to[0], to[2]]))) * o
                w = [p(a, o0), p(b, o0), p(b, o1), p(a, o1)]
                face = np.array([(w[0][0] + at[0], y0, w[0][1] + at[1]), (w[1][0] + at[0], y0, w[1][1] + at[1]), (w[2][0] + at[0], y1, w[2][1] + at[1]), (w[3][0] + at[0], y1, w[3][1] + at[1])])
                look = to * (y1 - y0) + np.array([0, 1.0, 0]) * (o0 - o1)
                H.quad(face, look, tone[row] if isinstance(tone, (list, tuple)) else tone, (stuff or {}).get(row, K.LICHEN))


def _floor(H: _Heap, outer, inner, y, tone=1):
    """Between two plans of the same kind, or all of it."""
    a, b = outer[0], inner[0] if inner is not None else outer[0] * 0
    for i in range(len(a)):
        j = (i + 1) % len(a)
        q = [(a[i][0], y, a[i][1]), (a[j][0], y, a[j][1]), (b[j][0], y, b[j][1]), (b[i][0], y, b[i][1])]
        H.quad(q if inner is not None else q[:3], (0, 1, 0), tone)


def _knob(n=6, tone=1, plain=False) -> _Heap:
    """One of the fifteen hundred little bells that crown the parapets: 1.35 m."""
    H = _Heap()
    if plain:  # as one sees it three metres over one's head
        H.turned([(.46, 0), (.38, .20), (.36, .52), (.17, .80)], n, tone, cap=False)
        H.box(.22, .58, .22, (0, .77, 0), tone + 1, top=.62)
        return H.done()
    H.box(.78, .16, .78, tone=tone)
    H.turned([(.40, .16), (.36, .34), (.34, .58), (.16, .74)], n, tone, cap=False)
    H.box(.34, .13, .34, (0, .72, 0), tone)
    H.box(.20, .50, .20, (0, .85, 0), tone + 1, top=.62)
    return H.done()


def _sitting(tone=7) -> _Heap:
    """A Buddha with crossed legs, 1.05 m high, as one sees him in his niche."""
    H = _Heap()

    def egg(c, r, m, n, lo=-1.0, tone=tone):
        v = np.linspace(math.asin(lo), math.pi / 2, m)
        t = np.linspace(0, math.tau, n + 1)
        D = np.stack([np.cos(v)[:, None] * np.sin(t), np.repeat(np.sin(v)[:, None], n + 1, 1), np.cos(v)[:, None] * np.cos(t)], -1)
        N = D / np.asarray(r)
        N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
        i, j = (a.ravel() for a in np.meshgrid(np.arange(m - 1), np.arange(n), indexing="ij"))
        k = i * (n + 1) + j
        P = (D * r + c).reshape(-1, 3)
        H._add(P, N.reshape(-1, 3), P[:, :2], np.full(len(P), tone), np.full(len(P), K.LICHEN), np.concatenate([np.column_stack([k, k + 1, k + n + 2]), np.column_stack([k, k + n + 2, k + n + 1])[i < m - 2]]))
    egg((0, .10, .12), (.50, .15, .32), 3, 8, -.2)  # his legs
    egg((0, .42, 0), (.25, .38, .17), 3, 7, -.6)
    egg((0, .62, -.01), (.31, .12, .15), 3, 6, -.7)
    egg((0, .90, .03), (.115, .15, .13), 4, 6, -.8)
    for s in (-1, 1):
        H.quad([(s * .30, .64, .02), (s * .37, .36, .03), (s * .28, .20, .22), (s * .22, .34, .16)], (s, 0, .8), tone)
    return H.done()


def _niche(one: _Heap, knob: _Heap) -> _Heap:
    """A Buddha's house on a parapet, 2 m wide: an arch in a frame, a moulded cornice, a roof in two steps and three knobs. Its front is at z = 0."""
    H, h = _Heap(), .52  # half the opening
    head = [(h * math.cos(t) , 1.18 + .66 * math.sin(t)) for t in np.linspace(0, math.pi, 6)]
    arch = [(h, .12), *head, (-h, .12)]
    wide, top, deep = .98, 1.98, 1.25
    for i in range(len(arch) - 1):  # the wall round it, its soffit and the frame that stands out from it
        (x0, y0), (x1, y1) = arch[i], arch[i + 1]
        if i == 0:
            H.quad([(wide, .12, 0), (h, .12, 0), (h, 1.18, 0), (wide, 1.18, 0)], (0, 0, 1), 1)
        elif i == len(arch) - 2:
            H.quad([(-wide, .12, 0), (-h, .12, 0), (-h, 1.18, 0), (-wide, 1.18, 0)], (0, 0, 1), 1)
        else:
            a, b = (x0 * wide / h if abs(x0) < .99 * h else math.copysign(wide, x0)), (x1 * wide / h if abs(x1) < .99 * h else math.copysign(wide, x1))
            H.quad([(x0, y0, 0), (x1, y1, 0), (b, top, 0), (a, top, 0)], (0, 0, 1), 1)
        mid = np.array([(x0 + x1) / 2, (y0 + y1) / 2 - (.9 if 0 < i < len(arch) - 2 else (y0 + y1) / 2)])
        H.quad([(x0, y0, .10), (x1, y1, .10), (x1 * .9, y1, -.75), (x0 * .9, y0, -.75)], (-mid[0], -mid[1], 0), 4)
        k = 1.27
        up = lambda x, y: (x * k, 1.18 + (y - 1.18) * k if y > 1.18 else y)
        (u0, v0), (u1, v1) = up(x0, y0), up(x1, y1)
        H.quad([(x0, y0, .10), (x1, y1, .10), (u1, v1, .10), (u0, v0, .10)], (0, 0, 1), 0)
        H.quad([(u0, v0, .10), (u1, v1, .10), (u1, v1, 0), (u0, v0, 0)], (mid[0], mid[1], 0), 2)
    for s in (-1, 1):  # (the two corners of wall over the shoulders of the arch)
        H.quad([(s * wide, 1.18, 0), (s * h, 1.18, 0), (s * wide, top, 0)], (0, 0, 1), 1)
    H.quad([(-h, .1, -.74), (h, .1, -.74), (h, 1.85, -.74), (-h, 1.85, -.74)], (0, 0, 1), 4)
    H.quad([(-h, .12, .1), (h, .12, .1), (h, .12, -.75), (-h, .12, -.75)], (0, 1, 0), 2)
    H.box(2 * wide, top, deep, (0, 0, -deep / 2), 2, skip="front top under")
    H.box(2 * wide, .12, .14, (0, 0, .07), 1)
    H.box(.34, .34, .16, (0, 1.86, .10), 0, top=.55)  # the demon's face over it
    H.box(2.24, .15, deep + .24, (0, top, -deep / 2), 0, skip="")
    H.box(1.86, .26, deep - .1, (0, top + .15, -deep / 2), 2)
    H.box(1.96, .10, deep, (0, top + .41, -deep / 2), 0, skip="")
    H.box(1.15, .30, .85, (0, top + .51, -deep / 2), 1)
    H.set(one, [(0, .12, -.33)], [0.0], [.98])
    H.set(knob, [(0, top + .81, -deep / 2), (.70, top + .51, -deep / 2), (-.70, top + .51, -deep / 2)], [0, 0, 0], [.95, .62, .62])
    return H.done()


def _pierced(one: _Heap, whole=True, rows=4, n=13) -> _Heap:
    """One of the seventy-two: rings like a lotus, a bell with diamonds cut through it, a square block and a shaft; 4.3 m. Not `whole`: the one whose top is off, with the Buddha looking out."""
    H = _Heap()
    H.turned([(1.86, 0), (1.86, .26), (1.74, .30), (1.74, .52), (1.55, .58), (1.60, .74), (1.40, .90), (1.38, 1.02), (1.21, 1.20)], 20, 0, cap=False)
    body = np.array([(1.20, 1.20), (1.20, 1.52), (1.18, 1.84), (1.13, 2.16), (1.02, 2.46)])
    r_, y_ = lambda y: np.interp(y, body[:, 1], body[:, 0]), body[:, 1]
    if not whole:
        rows = 1
    pt = lambda t, y, d=0.0: np.array([(r_(y) - d) * math.sin(t), y, (r_(y) - d) * math.cos(t)])
    for k in range(rows):
        y0, y1 = y_[k], y_[k + 1]
        for j in range(n):
            t0, t1 = (math.tau * (j + e + .5 * (k % 2)) / n for e in (0, 1))
            tm, ym, w, h = (t0 + t1) / 2, (y0 + y1) / 2, .40 * (t1 - t0), .42 * (y1 - y0)
            d = [(tm, ym - h), (tm + w, ym), (tm, ym + h), (tm - w, ym)]
            c = [(t0, y0), (t1, y0), (t1, y1), (t0, y1)]
            out = np.array([math.sin(tm), 0, math.cos(tm)])
            for i in range(4):
                a, b = d[i - 1], d[i]
                H.quad([pt(*c[i]), pt(*b), pt(*a)], out, 1 + (j * 7 + k * 5 + i) % 3 % 2)
                row = [c[i], c[(i + 1) % 4]] if i % 2 else [c[i], (tm, c[i][1]), c[(i + 1) % 4]]  # (the row over it and the one under it have their corners there)
                for u, v in zip(row, row[1:]):
                    H.quad([pt(*u), pt(*v), pt(*b)], out, 1 + (j * 3 + k) % 2)
                if i != 1:  # (all but one of a hole's four sides; the back of the lower right one is hard to see)
                    H.quad([pt(*a), pt(*b), pt(*b, .22), pt(*a, .22)], np.append(pt(tm, ym) - (pt(*a) + pt(*b)) / 2, 0)[:3], 4)
    if whole:
        H.turned([(.97, 1.22), (.97, 1.85), (.80, 2.44)], n, 5, cap=False)
        H.turned([(1.02, 2.46), (.90, 2.66), (.60, 2.80)], 20, 1, cap=False)
        H.box(1.06, .20, 1.06, (0, 2.72, 0), 1)
        H.box(1.18, .20, 1.18, (0, 2.92, 0), 0, skip="")
        H.turned([(.30, 3.12), (.18, 4.25)], 8, 2, smooth=False)
    else:
        H.turned([(1.20, 1.52), (.94, 1.52)], 2 * n, 0, cap=False)
        H.quad([(.95 * math.sin(t), 1.21, .95 * math.cos(t)) for t in np.linspace(0, math.tau, 12, endpoint=False)], (0, 1, 0), 3)
        H.set(one, [(0, 1.2, 0)], [0.0], [1.28])
    return H.done()


def _gate(knob: _Heap) -> _Heap:
    """The portal over a flight of stairs: two piers, stones that step out to meet each other, and over them the demon's head and a roof with knobs."""
    H = _Heap()
    for s in (-1, 1):
        H.box(.62, 2.35, 1.1, (s * 1.30, 0, 0), 1)
        H.box(.80, .16, 1.3, (s * 1.32, 1.95, 0), 0, skip="")
        H.box(.86, .24, 1.06, (s * 1.18, 2.35, 0), 1, skip="")
        H.box(.96, .24, 1.06, (s * .95, 2.59, 0), 2, skip="")
        H.box(.80, .24, 1.06, (s * .62, 2.83, 0), 1, skip="")
    H.box(2.6, .30, 1.1, (0, 3.07, 0), 1, skip="")
    H.box(.95, .85, 1.35, (0, 2.95, 0), 0, top=.72)
    H.box(2.9, .16, 1.35, (0, 3.37, 0), 0, skip="")
    H.box(2.1, .45, .95, (0, 3.53, 0), 2)
    H.box(1.2, .45, .75, (0, 3.98, 0), 1)
    H.set(knob, [(0, 4.43, 0), (.82, 3.98, 0), (-.82, 3.98, 0), (1.25, 3.53, 0), (-1.25, 3.53, 0)], [0] * 5, [1.15, .7, .7, .6, .6])
    return H.done()


def _flight(H: _Heap, side, foot: float, head: float, y0: float, y1: float, wide: float, cheek=.42):
    """Steps in the middle of a side, `foot` and `head` metres from the middle."""
    dx, dz = SIDES[side]
    pt = lambda u, y, d: (dz * u + dx * d, y, -dx * u + dz * d)
    m = max(2, round((y1 - y0) / .27))
    r, g = (y1 - y0) / m, (foot - head) / m
    for i in range(m):
        y, d = y0 + i * r, foot - i * g
        H.quad([pt(-wide / 2, y - .02, d), pt(wide / 2, y - .02, d), pt(wide / 2, y + r - .05, d), pt(-wide / 2, y + r - .05, d)], (dx, 0, dz), 3)
        H.quad([pt(-wide / 2, y + r - .05, d + .02), pt(wide / 2, y + r - .05, d + .02), pt(wide / 2, y + r, d + .02), pt(-wide / 2, y + r, d + .02)], (dx, 0, dz), 0)
        H.quad([pt(-wide / 2, y + r, d + .02), pt(wide / 2, y + r, d + .02), pt(wide / 2, y + r, d - g), pt(-wide / 2, y + r, d - g)], (0, 1, 0), 1)
    for s in (-1, 1):
        a, b = s * wide / 2, s * (wide / 2 + cheek)
        lift, ahead = .55, .35
        q = lambda u: [pt(u, y0 - .3, foot + ahead), pt(u, y0 - .3, head), pt(u, y1 + lift, head), pt(u, y0 + lift, foot + ahead)]
        H.quad(q(b), (dz * s, 0, -dx * s), 1)
        H.quad(q(a), (-dz * s, 0, dx * s), 2)
        H.quad([pt(a, y0 + lift, foot + ahead), pt(b, y0 + lift, foot + ahead), pt(b, y1 + lift, head), pt(a, y1 + lift, head)], (dx * .3, 1, dz * .3), 0)
        H.quad([pt(a, y0 - .3, foot + ahead), pt(b, y0 - .3, foot + ahead), pt(b, y0 + lift, foot + ahead), pt(a, y0 + lift, foot + ahead)], (dx, 0, dz), 0)


def _along(plan, each: float, gap: float, keep=0.0):
    """Spots spread evenly along the sides of a plan: where, which way is out, and whether they are the first or last of their stretch."""
    q, _ = plan
    out = []
    for i in range(len(q)):
        a, b = q[i], q[(i + 1) % len(q)]
        long = float(np.linalg.norm(b - a))
        way = (b - a) / long
        turn = math.atan2(way[1], -way[0])
        pieces = [(0.0, long)]
        if gap and min(abs((a + b) / 2)) < .05 and long > 2 * gap:
            pieces = [(0.0, long / 2 - gap), (long / 2 + gap, long)]
        for lo, hi in pieces:
            lo, hi = lo + keep, hi - keep
            n = int(max(0, round((hi - lo) / each)))
            out += [(*(a + way * (lo + (hi - lo) * (k + .5) / n)), turn) for k in range(n)]
    return np.array(out).reshape(-1, 3)


def mandala(p: dict) -> _Heap:
    H, rings = _Heap(), [tuple(map(float, r)) for r in p["rings"]]
    square, round_, (rb, yb, top) = rings[:-4], rings[-4:-1], rings[-1]
    knob, small = _knob(), _knob(5)
    buddha = _sitting()
    niche, gate = _niche(buddha, _knob(5, plain=True)), _gate(small)
    plans = [_plan(r, r, STEPPED) for r, _, _ in square]
    gap = 1.47  # (the stairs with their cheeks fill it)
    # the broad step it all stands on, plain and heavily moulded
    r, y0, y1 = square[0]
    h = y1 - y0
    _swept(H, plans[0], [(.55, y0 - 1.2), (.55, y0 + .22 * h), (.30, y0 + .24 * h), (.30, y0 + .34 * h), (.05, y0 + .42 * h), (.05, y0 + .80 * h), (.22, y0 + .84 * h), (.22, y1), (-.9, y1)], [6, 6, 0, 0, 1, 1, 0, 0, 1], gap=1.67)
    for k in range(1, len(square)):
        r, y0, y1 = square[k]
        _floor(H, plans[k - 1], plans[k], y0)
        h, up = y1 - y0, 1.12
        last = k == len(square) - 1
        # its wall: a foot, the band of reliefs, a cornice; and standing on it the parapet of the next gallery
        wall = [(.34, y0), (.34, y0 + .30), (.20, y0 + .36), (.10, y0 + .62), (0, y0 + .66), (0, y1 - .74), (.10, y1 - .70), (.26, y1 - .50), (.36, y1 - .46), (.36, y1 - .30), (.16, y1 - .20), (.16, y1)]
        tones = [1, 0, 1, 0, 1, 2, 1, 3, 0, 0, 1]
        if last:
            wall, tones = [*wall, (.10, y1 + .62), (.22, y1 + .66), (.22, y1 + .82), (-.5, y1 + .82), (-.5, y1)], [*tones, 1, 0, 0, 0, 2]
        else:
            wall, tones = [*wall, (.04, y1 + .04), (.04, y1 + up - .28), (.18, y1 + up - .20), (.18, y1 + up), (-1.35, y1 + up), (-1.35, y1 + up - .2), (-1.22, y1 + up - .28), (-1.22, y1)], [*tones, 0, 1, 1, 0, 0, 0, 2, 2]
        _swept(H, plans[k], wall, tones, gap=gap, stuff={5: K.CARVED, **({} if last else {18: K.CARVED})})
        T = _along(plans[k], 2.7, gap)
        post = _Heap()
        post.box(.42, h - 1.42, .16, (0, 0, .06), 1, skip="top under back")
        H.set(post, [(x, y0 + .66, z) for x, z, _ in T], T[:, 2])
        for i in range(4):  # the ends of the wall at the stairs
            dx, dz = list(SIDES.values())[i]
            for s in (-1, 1):
                pt = lambda d, y: (dz * s * gap + dx * d, y, -dx * s * gap + dz * d)
                H.quad([pt(r + .16, y0), pt(r - 1.3, y0), pt(r - 1.3, y1 + (.8 if last else up)), pt(r + .16, y1 + (.8 if last else up))], (-dz * s, 0, dx * s), 1)
        if not last:
            N = _along(plans[k], 3.35 if k < 4 else 3.6, gap, .25)
            step = lambda V, d, y: [(x + math.sin(t) * d, y, z + math.cos(t) * d) for x, z, t in V]
            H.set(niche, step(N, .10, y1 + up - .45), N[:, 2], tones=np.arange(len(N)) * 5 % 7 % 2)
            for i in range(len(N)):  # a knob in each gap between two
                a, b = N[i], N[(i + 1) % len(N)]
                if a[2] == b[2] and math.dist(a[:2], b[:2]) < 6:
                    H.set(small, [((a[0] + b[0]) / 2 - math.sin(a[2]) * .55, y1 + up, (a[1] + b[1]) / 2 - math.cos(a[2]) * .55)], [a[2]], [.9])
            c = [i for i in range(len(plans[k][0])) if np.prod(plans[k][1][i] * np.sign(plans[k][0][i])) > .5]
            H.set(knob, [(plans[k][0][i][0] - .55 * plans[k][1][i][0], y1 + up, plans[k][0][i][1] - .55 * plans[k][1][i][1]) for i in c], [0] * len(c), [1.1] * len(c))
        else:
            K_ = _along(plans[k], 2.4, gap, .3)
            H.set(small, [(x - math.sin(t) * .14, y1 + .82, z - math.cos(t) * .14) for x, z, t in K_], K_[:, 2], [.8] * len(K_))
    _floor(H, plans[-1], None, square[-1][2])
    for name, (dx, dz) in SIDES.items():
        for k, (r, y0, y1) in enumerate(square):
            run = (y1 - y0) * (1.15 if k == 0 else .86)
            _flight(H, name, r + (run if k == 0 else run * .8), r - (.0 if k == 0 else run * .2), y0, y1, 2.5 if k == 0 else 2.1)
            if k:
                H.quad([(dz * s * gap + dx * d, y1, -dx * s * gap + dz * d) for s, d in ((-1, r + .1), (1, r + .1), (1, r - 1.6), (-1, r - 1.6))], (0, 1, 0), 1)
            if k >= 2:
                H.set(gate, [(dx * (r - .55), y1, dz * (r - .55))], [math.atan2(dx, dz)])
        for q, (r, y0, y1) in enumerate(round_):
            _flight(H, name, r + (y1 - y0) * .9, r - .05, y0, y1, 1.9, .3)
        for s in (-1, 1):  # lions guard the foot
            H.box(.7, .5, 1.1, (dz * s * 2.5 + dx * (square[0][0] + 4.9), 0, -dx * s * 2.5 + dz * (square[0][0] + 4.9)), 0)
            H.set(buddha, [(dz * s * 2.5 + dx * (square[0][0] + 4.9), .45, -dx * s * 2.5 + dz * (square[0][0] + 4.9))], [math.atan2(dx, dz)], [1.0])
    # the three round terraces with their bells, plain as the ones below are rich
    bell, open_ = _pierced(buddha), _pierced(buddha, False)
    inner = [*round_[1:], (rb, yb, top)]
    for q, ((r, y0, y1), n, (r2, *_)) in enumerate(zip(round_, BELLS, inner)):
        H.turned([(r + .22, y0), (r + .22, y0 + .3), (r + .05, y0 + .34), (r, y1 - .28), (r + .14, y1 - .24), (r + .14, y1), (0, y1)], 72, 0, cap=False)
        at, t = (r + r2) / 2 + .1, math.tau * (np.arange(n) + .5) / n
        lost = [j for j in range(n) if (q, j) in ((0, 5), (1, 14))]
        for one, js in ((bell, [j for j in range(n) if j not in lost]), (open_, lost)):
            H.set(one, [(at * math.sin(t[j]), y1, at * math.cos(t[j])) for j in js], [t[j] for j in js], tones=[j * 7 % 5 % 2 for j in js])
    # and the great one
    f = (top - yb) / 8.5
    H.turned([(rb, yb), (rb, yb + .5 * f), (rb - .5, yb + .55 * f), (rb - .3, yb + .95 * f), (rb - .6, yb + 1.3 * f), (rb - 1.3, yb + 1.4 * f), (rb - 1.1, yb + 1.8 * f), (rb - 1.6, yb + 2.2 * f), (rb - 2.2, yb + 2.3 * f), (rb - 2.5, yb + 2.6 * f), (rb - 2.4, yb + 2.9 * f), (rb - 2.4, yb + 3.3 * f)], 64, 0, cap=False)
    R = rb - 2.7
    H.turned([(R + .3, yb + 3.3 * f), (R, yb + 3.4 * f), (R, yb + 4.4 * f), (R + .12, yb + 4.45 * f), (R + .12, yb + 4.7 * f), (R - .05, yb + 4.75 * f), (R - .35, yb + 5.4 * f), (R - 1.0, yb + 6.0 * f), (R - 2.2, yb + 6.4 * f), (R - 4.0, yb + 6.7 * f)], 64, 1, cap=False)
    H.box(.70 * R, .7 * f, .70 * R, (0, yb + 6.4 * f, 0), 1)
    H.box(.82 * R, .3 * f, .82 * R, (0, yb + 7.1 * f, 0), 0, skip="")
    H.turned([(.24 * R, yb + 7.4 * f), (.15 * R, yb + 9.6 * f)], 8, 2, smooth=False)
    return H


def _ribbed(n=8) -> _Heap:
    """The knob of a temple of Siva, 1.6 m: a jar with ribs on a square foot, and its stopper."""
    H = _Heap()
    H.box(1.0, .22, 1.0, tone=1)
    H.turned([(.40, .22), (.46, .40), (.46, .72), (.36, .94), (.18, 1.02)], n, 1, smooth=False, cap=False)
    H.turned([(.24, 1.02), (.24, 1.10), (.12, 1.16), (.12, 1.55)], 6, 2, smooth=False)
    return H.done()


def candi(p: dict) -> _Heap:
    H = _Heap()
    W, D = (float(v) / 2 for v in p["size"])
    tall, stairs = float(p["tall"]), p.get("stairs", "front")
    stairs = [stairs] if isinstance(stairs, str) else stairs
    R, f = min(W, D), tall / 47
    small = R < 7.5  # a hut of a temple, of which there are dozens: fewer stones and plainer knobs
    knob, wider = _knob(5, plain=True) if small else _ribbed(), 1.7 if small else 1.0
    foot = _plan(W, D, CROSS)
    low = .095 * tall
    gap = max(.05 * tall, 1.0) * .62
    wide = 1.5 * gap
    # the platform with its walk and a parapet that bears a row of knobs
    grand = R > 8
    k = .62 if grand else .80
    up = .9 * min(1, 1.3 * f + .3) if grand else 0
    _swept(H, foot, [(0, -.8), (0, .13 * low), (-.16 * f, .16 * low), (-.16 * f, .26 * low), (-.42 * f, .32 * low), (-.42 * f, .74 * low), (-.18 * f, .80 * low), (-.05 * f, .86 * low), (-.05 * f, low), *([(-.2, low + .05), (-.2, low + .75 * up), (-.08, low + .8 * up), (-.08, low + up), (-.75, low + up), (-.75, low)] if up else [])],
           [0, 0, 1, 1, 2, 1, 3, 0, 1, 1, 1, 0, 0, 2], gap=gap, stuff={4: K.CARVED, 9: K.CARVED})
    _floor(H, _plan(W - .4 * f, D - .4 * f, CROSS), None, low)
    if up:
        T = _along(foot, (1.9 * f + .5) * wider, gap, .1)
        H.set(knob, [(x - math.sin(t) * .42, low + up, z - math.cos(t) * .42) for x, z, t in T], T[:, 2], [.62 * f + .3] * len(T))
    # the house: two storeys to look at, a deep cornice over each
    body, y = .30 * tall, low
    w, d = k * W, k * D
    for i in range(2):
        h = body * (.52, .48)[i]
        plan = _plan(w * (1 - .04 * i), d * (1 - .04 * i), CROSS)
        _swept(H, plan, [(.5 * f, y), (.5 * f, y + .10 * h), (.2 * f, y + .13 * h), (.2 * f, y + .2 * h), (0, y + .22 * h), (0, y + .74 * h), (.22 * f, y + .78 * h), (.22 * f, y + .82 * h), (.62 * f, y + .88 * h), (.62 * f, y + .96 * h), (.2 * f, y + h), (-1.2 * f, y + h)],
               [0, 1, 1, 0, 1, 1, 3, 3, 0, 0, 1], stuff={4: K.CARVED})
        T = _along(plan, 1.9 * f * wider, 0, .1)
        post = _Heap()
        post.box(.55 * f, .52 * h, .55 * f, (0, 0, .1 * f), 0, skip="top under back")
        H.set(post, [(x, y + .22 * h, z) for x, z, _ in T], T[:, 2])
        for name, (dx, dz) in SIDES.items():  # a door over each stair, elsewhere a niche
            r = (w if dx else d) * (1 - .04 * i)
            door, high = (.085 * R, .56 * h) if name in stairs and i == 0 else (.055 * R, .40 * h)
            at = lambda u, v, e: (dz * u + dx * (r + e), v, -dx * u + dz * (r + e))
            to, a = (dx, 0, dz), y + (.06 if name in stairs and i == 0 else .26) * h
            e = .52 * f
            H.quad([at(-door, a, e), at(door, a, e), at(door, a + high, e), at(-door, a + high, e)], to, 5)
            for s in (-1, 1):
                H.quad([at(s * door, a, e + .1), at(s * door * 1.5, a, e + .1), at(s * door * 1.5, a + high * 1.12, e + .1), at(s * door, a + high * 1.12, e + .1)], to, 0)
                H.quad([at(s * door * 1.5, a, e + .1), at(s * door * 1.5, a, -.1), at(s * door * 1.5, a + high * 1.12, -.1), at(s * door * 1.5, a + high * 1.12, e + .1)], (dz * s, 0, -dx * s), 1)
            H.quad([at(-door * 1.5, a + high, e + .1), at(door * 1.5, a + high, e + .1), at(door * 1.1, a + high * 1.4, e), at(-door * 1.1, a + high * 1.4, e)], (dx, .3, dz), 1)
        # a row of small knobs on the ledge over it, and one storey of the house looks as if it stood on the other
        T = _along(_plan((w + .3 * f) * (1 - .04 * i), (d + .3 * f) * (1 - .04 * i), CROSS), 2.0 * f * wider, 0, .1)
        H.set(knob, [(x, y + .98 * h, z) for x, z, _ in T], T[:, 2], [1.0 * f] * len(T))
        y += h
    # the roof: tier on tier, each a small copy of the house, with knobs on every ledge
    tiers = 6 if grand else 4
    left = tall - y
    share = np.array([1.0, .88, .77, .67, .58, .50][:tiers])
    share *= .77 / share.sum()
    for i in range(tiers):
        s = 1 - .90 * (i / tiers) ** .94
        h, wi, di = float(share[i]) * left, .84 * w * s, .84 * d * s
        plan = _plan(wi, di, CROSS)
        _swept(H, plan, [(.12 * f, y - .1), (.12 * f, y + .12 * h), (0, y + .16 * h), (0, y + .60 * h), (.36 * f, y + .72 * h), (.36 * f, y + .82 * h), (.05, y + .86 * h), (-.3 * wi, y + .90 * h)], [1, 0, 1, 2, 0, 0, 1], stuff={2: K.CARVED})
        n = _along(plan, max(1.45 * f, .6) * wider, 0, 0)
        rib = _Heap()
        rib.box(.42 * f, .50 * h, .3 * f, (0, 0, .08 * f), 0, skip="top under back")
        H.set(rib, [(x, y + .14 * h, z) for x, z, _ in n], n[:, 2])
        out = lambda V, e: [(x + math.sin(a) * e, 0, z + math.cos(a) * e) for x, z, a in V]
        big = min(1.02 * h / 1.6, 2.5 * f)
        if i < tiers - 1:  # the last carries nothing but the one great knob that ends the tower
            c = [j for j in range(len(plan[0])) if np.prod(plan[1][j] * np.sign(plan[0][j])) > .5]
            H.set(knob, [(q[0] - .25 * f * g[0], y + .84 * h, q[1] - .25 * f * g[1]) for q, g in ((plan[0][j], plan[1][j]) for j in c)], [0] * len(c), [big] * len(c))
            H.set(knob, [(x, y + .84 * h, z) for x, _, z in out(n, -.3 * f)], n[:, 2], [.78 * big] * len(n))
        for name, (dx, dz) in SIDES.items():
            r = wi if dx else di
            deep, broad, e = 1.0 * f, max(.42 * (d if dx else w) * s, .5 * f), r + .32 * f  # the middle of each side stands out all the way up, a small shrine on every ledge
            H.box(broad if dz else deep, .80 * h, broad if dx else deep, (dx * e, y + .02 * h, dz * e), 0)
            H.box(1.16 * broad if dz else 1.4 * deep, .12 * h, 1.16 * broad if dx else 1.4 * deep, (dx * e, y + .82 * h, dz * e), 0)
            if grand and s > .35:
                q = r + .33 * f + deep / 2
                H.quad([(dx * q + dz * u * .24 * broad, v, dz * q - dx * u * .24 * broad) for u, v in ((-1, y + .18 * h), (1, y + .18 * h), (1, y + .62 * h), (-1, y + .62 * h))], (dx, 0, dz), 5)
            H.set(knob, [(dx * e + dz * u * .32 * broad, y + .94 * h, dz * e - dx * u * .32 * broad) for u in ((-1, 0, 1) if grand and s > .5 else (0,))], [math.atan2(dx, dz)] * (3 if grand and s > .5 else 1), [big * (1.0 if grand and s > .5 else 1.2)] * (3 if grand and s > .5 else 1))
        y += h
    z = left * .25 / 1.55
    H.set(knob, [(0, y - .10 * z, 0)], [0.0], [z * 1.05])
    for name in stairs:
        dx, dz = SIDES[name]
        r = W if dx else D
        _flight(H, name, r + low * .75, r - low * .15, 0, low, wide, .3 * gap)
        if grand:
            ka = _gate(_knob(5))
            H.set(ka, [(dx * (r - .6), low, dz * (r - .6))], [math.atan2(dx, dz)], [gap / 1.75])
    return H


def build(M, p: dict) -> tuple[float, float]:
    """Into the kit, in the axes of the thing; and the spot a `turn` goes round."""
    from .buildings import BLANK
    at = [float(v) for v in p.get("at", (0, 0, 0))]
    (mandala if p["is"] == "mandala" else candi)(p).into(M, at, _palette(M.wear[BLANK][1]))
    return at[0], at[2]


def here(w, cc: str) -> bool:
    return cc in LANDS and ISLAND[0] < w.frame.lon < ISLAND[2] and ISLAND[1] < w.frame.lat < ISLAND[3]


def take(w, cc: str, gone: list) -> list:
    """Takes Java's old temples from the buildings, and gives back those of `gone`, the ruins, that are none."""
    from .necropolis import _box, _called, _name
    near = w.data.get("near") or {}
    if not here(w, cc):
        return gone
    houses = [f for f in [*near.get("building", []), *near.get("building_part", [])] if f.geom.geom_type in ("Polygon", "MultiPolygon")]
    holy = [f for f in houses if f.props.get("class") == "temple" or f.props.get("subtype") == "religious"]
    named = [f for f in houses if NAME.search(_name(f)) and not re.search(r"(?i)museum|hotel|kantor|resto|parkir|masjid", _name(f))]
    done, out = [], set()
    for f in named:
        if GREAT.search(_name(f)) and f.geom.area > 3000 and f in holy:
            q = shapely.Polygon(max(getattr(f.geom, "geoms", [f.geom]), key=lambda g: g.area).exterior)
            in_ = [g for g in holy if g is f or q.buffer(2).contains(g.geom.representative_point())]
            told = sorted({(round(max(_box(shapely.Polygon(g.geom.exterior))[3:]) / 2, 1), float(g.props["min_height"]), float(g.props["height"])) for g in in_ if g.props.get("min_height") and g.props.get("height") and g.geom.geom_type == "Polygon"}, key=lambda r: r[1])
            whole = len(told) == len(RINGS) - 1 and all(a[2] == b[1] and a[0] > b[0] for a, b in zip(told, told[1:]))
            rings = [(round(.985 * max(_box(q)[3:]) / 2, 1), 0.0, told[0][1]), *told] if whole else RINGS
            rings = [*rings[:-1], (*rings[-1][:2], max(rings[-1][2], rings[-1][1] + 8.5))]
            done.append({"kind": "mandala", "poly": q, "tall": rings[-1][2] + 1, "rings": [list(r) for r in rings], "drawn": whole, "name": _name(f), "called": _called(f)})
            out |= {id(g) for g in in_}
    lie = [f.geom.centroid for f in named] + [shapely.Point(q["poly"].centroid) for q in done]
    for f in houses:
        if id(f) in out or not (f in named or f in holy and any(c.distance(f.geom.centroid) < 350 for c in lie)):
            continue
        q = shapely.make_valid(max(getattr(f.geom, "geoms", [f.geom]), key=lambda g: g.area))
        o, a, b, la, lb = _box(q)
        if not 12 < q.area < 2500 or lb < .55 * la or f.props.get("num_floors"):
            continue
        size = math.sqrt(la * lb)
        done.append({"kind": "candi", "poly": q, "tall": float(f.props.get("height") or 0) or round(float(np.interp(size, [3, 6, 13, 20, 34], [5.5, 11, 22, 33, 47])), 1), "name": _name(f), "called": _called(f)})
        out.add(id(f))
    if not done:
        return gone
    towers = [q for q in done if q["kind"] == "candi"]
    for q in towers:  # the small ones look at the great one before them
        c = np.array(q["poly"].centroid.coords[0])
        to = np.zeros(2)
        for g in towers:
            v = np.array(g["poly"].centroid.coords[0]) - c
            if 0 < (d := float(np.hypot(*v))) < 120 and g["poly"].area > 1.5 * q["poly"].area:
                to += v / d * g["poly"].area / d ** 2
        q["to"] = tuple(to) if np.hypot(*to) > 0 else (1.0, 0.0)  # and that one to the sunrise
        q["all"] = q["poly"].area > 600
    w.data["tombs"] = (w.data.get("tombs") or []) + done
    for k in ("building", "building_part"):
        if k in near:
            near[k] = [f for f in near[k] if id(f) not in out]
    keys = {f.props.get("id") for f in houses if id(f) in out} - {None}
    for ring in ("mid", "far"):
        if isinstance(w.data.get(ring), dict):
            w.data[ring]["building"] = [f for f in w.data[ring].get("building", []) if f.props.get("id") not in keys]
    w.data["dark"] = [*(w.data.get("dark") or []), *((*map(float, q["poly"].centroid.coords[0]), math.sqrt(q["poly"].area / math.pi) + 60) for q in done if q["poly"].area > 150)]
    w.note("old temples of Java", "inferred", "Overture buildings", f"{len(done)} outlines stand as temples of dark stone; " + ("Borobudur's terraces go by the map's rings and heights, its niches and bells by their known number" if any(q.get("drawn") for q in done) else "how high each is follows from its width as at Prambanan, and its carving is made up"))
    return [f for f in gone if id(f) not in out]


def told(w, q: dict) -> tuple[list[dict], float, np.ndarray]:
    """The parts as a place file would tell them, how they are turned, and where their middle is."""
    from .necropolis import _box
    from .things import _turned
    o, a, b, la, lb = _box(q["poly"])
    turn = (math.degrees(math.atan2(a[1], a[0])) + 45) % 90 - 45  # (square, so the least turn will do)
    c = o + a * la / 2 + b * lb / 2
    look = {"of": "weathered", "colour": STONE}
    if q["kind"] == "mandala":
        return [{"is": "mandala", **look, "rings": q["rings"]}], turn, c
    if abs(math.cos(math.radians(turn)) * a[0] + math.sin(math.radians(turn)) * a[1]) < .7:
        la, lb = lb, la
    side = max(SIDES, key=lambda s: float(np.dot(_turned(*SIDES[s], turn), q.get("to", (1.0, 0.0)))))
    return [{"is": "candi", **look, "size": [round(la, 1), round(lb, 1)], "tall": q["tall"], "stairs": list(SIDES) if q.get("all") else side}], turn, c


def garden(w) -> list:
    """The grass round them, which is cut and has neither bush nor tree on it: the maps of leaf heights are ten metres coarse and let the wood run up to the first step."""
    great = [q["poly"].buffer(46 if q["kind"] == "mandala" else float(np.clip(.9 * q["tall"], 10, 34))) for q in w.data.get("tombs") or [] if q["kind"] in ("mandala", "candi")]
    return [g for g in shapely.get_parts(shapely.union_all(great)) if g.area > 1] if great else []


def lay(w) -> None:
    """The ground about them as visitors find it: a walk of the same dark stone along the foot, one from each of Borobudur's stairs, and lawn. What somebody has told of the ground stays."""
    lawns = garden(w)
    if not lawns:
        return
    from . import surface
    ours = [q for q in w.data["tombs"] if q["kind"] in ("mandala", "candi")]
    seen = [q["geom"] for q in w.data.get("grounds") or []]
    walk = [q["poly"].buffer(7.5 if q["kind"] == "mandala" else 5.5, join_style="mitre") for q in ours if q["poly"].area > 60]
    for q in ours:
        if q["kind"] == "mandala":
            _, turn, c = told(w, q)
            from .things import _turned
            far = q["rings"][0][0] + 48
            walk += [shapely.LineString([c, c + np.array(_turned(dx * far, dz * far, turn))]).buffer(2.6, cap_style="flat") for dx, dz in SIDES.values()]
    near = shapely.union_all([g.buffer(40) for g in lawns])
    walk += [f.geom.buffer(max(surface.width_of(f), 2.2) / 2, cap_style="flat").intersection(near) for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and f.props.get("class") in ("footway", "path", "pedestrian", "steps") and f.geom.intersects(near)]
    walk = shapely.union_all(walk).buffer(2.5, join_style="mitre").buffer(-2.5, join_style="mitre") if walk else shapely.Polygon()
    ways = [f.geom.buffer(surface.width_of(f) / 2 + .3, cap_style="flat") for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and f.props.get("class") not in ("footway", "path", "steps", "pedestrian")]
    whole = lambda g: [q for q in shapely.get_parts(shapely.make_valid(g)) if q.geom_type == "Polygon" and q.area > 2]
    taken = shapely.union_all(ways + seen)
    lawn = [q for g in lawns for q in whole(g.difference(shapely.union_all([taken, walk])))]
    w.data["grounds"] = [dict(geom=q, laid="grass", colour=None, along=None) for q in lawn] + [dict(geom=q, laid="stone", colour="#77746b", along=None) for q in whole(walk.difference(taken))] + (w.data.get("grounds") or [])
    w.note("lawns round Java's old temples", "invented", "", f"{sum(q.area for q in lawn) / 1e4:.1f} ha of cut grass and a walk of dark stone along the foot, as at all of them that are looked after")

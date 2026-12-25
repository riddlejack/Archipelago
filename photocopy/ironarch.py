"""The great iron arches of the 1870s and 80s: the Ponte Luís I and the Ponte Maria Pia over the Douro at Porto, and the viaduct of Garabit.

Each is two ribs of open ironwork that lean towards each other, a level girder that rests on their backs and on iron towers, and
feet of granite. What tells them apart is a row in `SHAPES`: where the panels of the arch begin, how high its chords lie, where the towers stand.

Published. Luís I (Universidade do Porto, on carrying the Metro over it): chord 172 m, rise 45.1, upper deck 391.25 m in 13 spans of bays of 4.225, 4 and 3.833 m,
girders 5 m deep, towers of 28.077 and 23 m, lower deck 174 m in spans of 33 and 36 m hung at four places. Maria Pia: chord 160 m, rise 42.6,
deck 354 m, side spans 37.39 m, three towers on Gaia's bank and two on Porto's. Garabit: chord 165 m, rise 52, iron deck 448 m, towers up to 61 m on masonry of 18.
On the map: the pylons of Luís I, 178 m from middle to middle, and its tower on Gaia's bank.
Measured on photographs by those: the panels, how deep the arch of Luís I is at its foot (its two chords are parabolas to within a hand), bays,
brackets, granite. Invented: which way each thin brace crosses, and the sizes of rivets."""
from __future__ import annotations

import math
from dataclasses import replace

import numpy as np
import shapely

from . import kit as K
from .buildings import ACCENT, BLANK, TRIM
from .greats import WHOLE, Place, _shade, block, loft, pierced, quad, wearing

# all in metres from the middle of the arch, and up from the deck. top, under: the arch's chords at its crown and at its foot. ribs: half the way between them
# at the crown, and how much more for each metre further down. girder: top, bottom, half the way between its two sides, a bay. towers: where, how long their iron is (0: down to the ground)
SHAPES = {
    "luis": dict(foot=86.0, nodes=(0, 6, 12, 18, 25.2, 32.4, 39.6, 46.8, 54, 62, 70, 78, 86), top=(-1.6, -34.5), under=(-8.4, -50.5), ribs=(3.35, .1025), chords=(.72, .95), web=.52,
                 girder=(-.95, -5.35, 2.85, 4.1), half=5.15, ends=(-165.3, 226.0), posts=(54.0,), touch=(32.4,), towers=((-131.2, 23.0), (-89.0, 28.08), (89.0, 28.08)), piers=(135.5, 182.0), lean=(.030, .058),
                 pylons=89.0, lower=(-48.9, 93.3, 4.4), hangers=(18.0, 54.0), granite="#a59b8a", brackets=True),
    "mariapia": dict(foot=80.0, nodes=(0, 8, 16, 24, 32, 40, 47.5, 54.5, 61, 67, 72.5, 77, 80), top=(-.3, -47.9), under=(-10.3, -47.9), ribs=(1.98, .125), chords=(.62, .62), web=.42,
                     girder=(-.35, -3.85, 1.55, 2.5), half=2.3, ends=(-195.9, 158.5), posts=(54.5,), touch=(25.0,), towers=((-158.5, 0), (-121.1, 0), (-83.7, 0), (83.7, 0), (121.1, 0)), piers=(), lean=(.034, .080), granite="#9c9181"),
    "garabit": dict(foot=82.5, nodes=(0, 8.2, 16.4, 24.6, 32.8, 40.6, 48, 55, 61.5, 67.5, 73, 78, 82.5), top=(-4.0, -60.9), under=(-14.0, -60.9), ribs=(3.14, .146), chords=(.62, .62), web=.42,
                    girder=(1.66, -3.5, 2.5, 3.7), half=2.3, ends=(-307.1, 140.6), posts=(37.0,), touch=(12.32,), towers=((-255.3, 0), (-199.8, 0), (-144.3, 0), (-88.8, 61.2), (88.8, 61.2)), piers=(), lean=(.036, .085), granite="#8f8a80", hoops=True),
}

MIDDLE = {"luis": (41.139911, -8.609432), "mariapia": (41.13975, -8.59722), "garabit": (44.97539, 3.17715)}  # of the arch: Luís I lies between the pylons the map draws
WIDE = 62.0  # how far from its line a survey can have filled the air under an arch


def _place(w, b, arch):
    """Where one of them stands: its measures, its middle, the way from south to north, across, and how far its ends lie; or None for another
    bridge of that name, or a piece of this one."""
    if (S := SHAPES.get(arch)) is None:
        return None
    d = b.c[-1] - b.c[0]
    d = d / np.hypot(*d) * (-1 if d[1] > 0 else 1)
    n = np.array([-d[1], d[0]])
    line = (b.c[0] + b.c[-1]) / 2
    mid = np.array(w.frame.xz(*MIDDLE[arch]), float).ravel()
    if abs(float((mid - line) @ n)) > 15 or not shapely.LineString(b.c).buffer(30).contains(shapely.Point(mid)):
        return None
    mid = mid if S.get("pylons") else line + d * float((mid - line) @ d)
    ends = sorted(float((q - mid) @ d) for q in b.c[[0, -1]])
    return S, mid, d, n, (min(ends[0], S["ends"][0]), max(ends[1], S["ends"][1]))


def _dig(w, S, mid, d, n, ends) -> bool:
    """Take what the survey made of it out of the ground, if the finest ground holds all of it."""
    from .ronda import bank_to_bank
    from .surface import rasterize
    if not all(w.grids[0].contains(*(mid + d * a), 30).all() for a in ends):
        return False
    foot, G = S["foot"], w.ground[0]
    for a0, a1 in ((ends[0] + 2, -foot - 1), (-foot - 1, foot + 1), (foot + 1, ends[1] - 2)):
        m, _, _, new = bank_to_bank(w, mid, d, n, a0, a1, S["half"] + 5.5)
        G[m] = np.minimum(G[m], new)
    # where the laser met the crown and no water beside it, the hollow between was filled with a cone (Garabit's stood 90 m high in its lake)
    a = np.arange(-foot, foot + .1, 2.0)
    high = w.height(*(mid + a[:, None] * d).T) - np.maximum(*(w.height(*(mid + a[:, None] * d + v * n).T) for v in (-WIDE, WIDE)))
    if (high > 15).any():
        m, s, _, new = bank_to_bank(w, mid, d, n, -foot, foot, WIDE)
        k = np.interp(s, a, np.convolve(high > 15, np.ones(5), "same") > 0) > .5
        G[m] = np.where(k, np.minimum(G[m], new), G[m])
    if len(w.grids) > 1:  # and the coarser ground the same
        g = w.grids[1]
        m = rasterize([(shapely.LineString([mid + d * ends[0], mid + d * ends[1]]).buffer(WIDE, cap_style="flat"), 1)], g) > 0
        w.ground[1][m] = np.minimum(w.ground[1][m], w.height(*(q[m] for q in g.centres())))
    return True


def dig(w, B) -> None:
    """The same before the water is filled and any bridge there has its height: what passes under the arch would stand on that ridge (a footbridge of Gaia's stood on
    it over the trams, and pushed their deck up)."""
    from .bridges import FAMOUS, _known
    for b in B:
        i = _known(b.name) if b.name else None
        if i is not None and FAMOUS[i][2].get("build") == "ironarch" and (at := _place(w, b, FAMOUS[i][2]["arch"])):
            _dig(w, *at)


def settle(w, B) -> None:
    """Lay their decks straight and level where they stand, and part the two decks of Luís I, which the map draws as one."""
    from .bridges import STEP, Bridge, _band
    for b in list(B):
        if b.more.get("build") != "ironarch":
            continue
        if (at := _place(w, b, b.more.get("arch"))) is None:
            b.more.pop("build")
            b.kind = "ribs"
            continue
        S, mid, d, n, ends = at
        shore = lambda a, wide: float(np.median(w.height(*np.array([mid + d * (a + math.copysign(k, a)) + n * v for k in (3, 6, 9) for v in (-wide, 0, wide)]).T)))

        def laid(b, a0, a1, half, y0, y1, level, ramp):
            a = np.linspace(a0, a1, max(2, round((a1 - a0) / STEP)) + 1)
            b.c, b.n, b.half, b.s = mid + a[:, None] * d, np.repeat(n[None], len(a), 0), np.full(len(a), half), a - a0
            to = np.where(a < (a0 + a1) / 2, y0, y1)
            u = np.clip(np.minimum(a - a0, a1 - a) / ramp, 0, 1)
            b.y = to + (level - to) * u * u * (3 - 2 * u)
            b.outline, b.ends, b.rail = _band(b), (True, True), b.rail

        near = _dig(w, *at)
        y0, y1 = (shore(a, 3.0) for a in ends) if near else (float(q) for q in (b.y[[0, -1]] if (b.c[-1] - b.c[0]) @ d > 0 else b.y[[-1, 0]]))
        level = max(y0, y1) if abs(y0 - y1) > 2.5 else (y0 + y1) / 2
        laid(b, *ends, S["half"], y0, y1, level, 14.0)
        if S.get("lower"):
            low, end, half = S["lower"]
            q0, q1 = shore(-end, 2.0), shore(end, 2.0)
            road = float(np.clip((q0 + q1) / 2, level + low - 2, level + low + 2))
            u = Bridge(b.s, b.c, b.n, b.half, b.y, b.low, (-2.7, 2.7), b.name, {**{k: v for k, v in b.tags.items() if k != "railway"}, "level": 1}, [q for q in b.lines if q[4] < .6 * (ends[1] - ends[0])], kind="beam",
                       more={k: v for k, v in b.more.items() if k in ("water", "paint", "stone")} | {"build": "ironlower"})
            laid(u, -end, end, half, q0, q1, road, 10.0)
            u.low = np.minimum(np.maximum(w.height(*u.c.T), b.more.get("water", -1e4)), u.y)
            u.strips = [(-4.1, -2.75, .17, "foot", (0, 0)), (-2.7, 2.7, 0, "cars", (1, 1)), (2.75, 4.1, .17, "foot", (0, 0))]
            B.append(u)
            b.more["under"] = road - level
            b.lines, b.road, b.rail = [(-3.95, 2.1, "pedestrian", 0, b.length), (3.95, 2.1, "pedestrian", 0, b.length), (-1.6, 3.2, "rail", 0, b.length), (1.6, 3.2, "rail", 0, b.length)], None, True
            b.strips = [(-5.0, -2.95, 0, "foot", (0, 0)), (-2.9, 2.9, 0, "rail", (1, 1)), (2.95, 5.0, 0, "foot", (0, 0))]
            b.tags["level"] = 2
            b.more["paved"] = True
        b.low = np.minimum(np.maximum(w.height(*b.c.T), b.more.get("water", -1e4)), b.y)
        if "on" in b.more:
            b.more["on"] = b.low <= b.more.get("water", -1e4) + .05
        at = np.arange(ends[0] - 4, ends[1] + 4.1, 2.0)
        b.more |= {"mid": tuple(map(float, mid)), "way": tuple(map(float, d)), "level": level, "iron": ends,
                   "beds": (tuple(at.tolist()), *(tuple(np.round(w.height(*(mid + at[:, None] * d + v * n).T) - level, 1).tolist()) for v in (-9, 0, 9)))}


class _Iron:
    """The arch in its own measures."""

    def __init__(self, S, y=None):
        self.S = S
        self.y = (S.get("lower") or (0,))[0] if y is None else y  # the lower road
        self.nodes = [-q for q in S["nodes"][:0:-1]] + list(S["nodes"])

    def lie(self, chord, a):
        crown, foot = self.S[chord]
        return crown + (foot - crown) * (a / self.S["foot"]) ** 2

    def half(self, h):
        w, k = self.S["ribs"]
        return w + k * max(self.S["top"][0] - h, 0)

    def on(self, chord, a, side):
        h = float(self.lie(chord, a))
        return a, side * self.half(h), h


def _cross(M, at, P, Q, wide, sort=K.ROLLED, high=None):
    """Two braces across a panel: P and Q are its two sides, each foot first."""
    M.bar(at(*P[0]), at(*Q[1]), wide, high or wide, sort)
    M.bar(at(*P[1]), at(*Q[0]), wide, high or wide, sort)


def _arch(M, at, I):
    S, N, n = I.S, I.nodes, len(I.nodes)
    up, low = S["chords"]
    web = S["web"]
    for e in (-1, 1):
        for chord, t in (("top", up), ("under", low)):
            for a0, a1 in zip(N, N[1:]):
                q = np.linspace(a0, a1, 3)
                for s0, s1 in zip(q, q[1:]):
                    M.bar(at(*I.on(chord, s0, e)), at(*I.on(chord, s1, e)), t, t * .9, K.BOX, along=float(s0 - N[0]))
        for i, a in enumerate(N):
            f, h = I.on("under", a, e), I.on("top", a, e)
            if h[2] - f[2] > 1.2:
                M.bar(at(*f), at(*h), web, web, K.LACED)
        for a0, a1 in zip(N, N[1:]):
            P, Q = [[I.on(c, a, e) for c in ("under", "top")] for a in (a0, a1)]
            deep = max(P[1][2] - P[0][2], Q[1][2] - Q[0][2])
            if deep < 1.6:
                continue
            for u, v, s in ((P[0], Q[1], -.1), (P[1], Q[0], .1)):  # they pass each other
                p, q = (np.array(k) + (0, s, 0) for k in (u, v))
                M.bar(at(*p), at(*q), web, web * .8, K.LACED)
            m0, m1 = ((np.array(k[0]) + k[1]) / 2 for k in (P, Q))
            M.bar(at(*m0), at(*m1), .16, .2, K.ROLLED)
    for i, a in enumerate(N):  # held apart: a strut at every post, above and below, with braces between and across
        for chord, t in (("top", .42), ("under", .36)):
            l, r = I.on(chord, a, -1), I.on(chord, a, 1)
            M.bar(at(*l), at(*r), t, t, K.LACED)
        f, h = (I.on("under", a, e) for e in (-1, 1)), (I.on("top", a, e) for e in (-1, 1))
        f, h = list(f), list(h)
        if h[0][2] - f[0][2] > 4:
            _cross(M, at, (f[0], h[0]), (f[1], h[1]), .2, K.LACED)
        if i + 1 < n:
            b = N[i + 1]
            for chord, t, sort in (("top", .38, K.BOX), ("under", .34, K.LACED)):
                if chord == "top" and abs(a + b) / 2 < S["touch"][0] - 4 and S["top"][0] > -3:
                    continue  # the girder itself lies between them there
                _cross(M, at, (I.on(chord, a, -1), I.on(chord, a, 1)), (I.on(chord, b, -1), I.on(chord, b, 1)), t, sort, t * .6)


def _girder(M, at, I):
    S = I.S
    top, low, half, bay = S["girder"]
    a0, a1 = S["ends"]
    stops = sorted({a0, a1, *(q[0] for q in S["towers"]), *S["piers"], *(e * q for q in (*S["posts"], *S["touch"]) for e in (-1, 1))})
    marks = []
    for u, v in zip(stops, stops[1:]):
        marks += list(np.linspace(u, v, max(1, round((v - u) / bay)) + 1)[:-1])
    marks.append(a1)
    for e in (-1, 1):
        for h, w, t in ((top, .5, .34), (low, .55, .36)):
            for u, v in zip(marks, marks[1:]):
                M.bar(at(u, e * half, h), at(v, e * half, h), w, t, K.BOX, along=u - a0)
        for i, a in enumerate(marks):
            big = any(abs(a - q) < .1 for q in stops)
            M.bar(at(a, e * half, low), at(a, e * half, top), .5 if big else .16, .42 if big else .2, K.LACED if big else K.ROLLED)
            if i + 1 < len(marks):
                b = marks[i + 1]
                M.bar(at(a, e * (half - .07), top), at(b, e * (half - .07), low), .30, .14, K.BOX)
                M.bar(at(a, e * (half + .07), low), at(b, e * (half + .07), top), .20, .10, K.BOX)
    for i, a in enumerate(marks):
        M.bar(at(a, -half, low), at(a, half, low), .2, .24, K.ROLLED)
        M.bar(at(a, -half, min(top, -.5)), at(a, half, min(top, -.5)), .24, .5, K.ROLLED)
        if i % 2 == 0:
            _cross(M, at, ((a, -half, low), (a, -half, min(top, -.8))), ((a, half, low), (a, half, min(top, -.8))), .12)
        if i + 1 < len(marks):
            b = marks[i + 1]
            _cross(M, at, ((a, -half, low), (a, half, low)), ((b, -half, low), (b, half, low)), .14)
    return marks


def _edges(M, at, I, marks):
    """The footways stand out on curved brackets, and the plate along the edge hangs down between them in small arches."""
    top, low, half, _ = I.S["girder"]
    out = I.S["half"]
    for e in (-1, 1):
        for a in marks:
            r = out - half - .06
            q = [(half + .06 + r * math.sin(t), -.62 - 1.9 * (1 - math.sin(t))) for t in np.linspace(0, math.pi / 2, 5)]
            for (v0, h0), (v1, h1) in zip(q, q[1:]):
                M.bar(at(a, e * v0, h0), at(a, e * v1, h1), .12, .16, K.ROLLED)
        for u, v in zip(marks, marks[1:]):
            k = 6
            a = np.linspace(u, v, k + 1)
            y = -.42 - .5 * (2 * (a - u) / (v - u) - 1) ** 2
            for i in range(k):
                for z, s in ((out, 1), (out - .05, -1)):
                    n = at.n * e * s
                    quad(M, [at(a[i], e * z, y[i]), at(a[i + 1], e * z, y[i + 1]), at(a[i + 1], e * z, .1), at(a[i], e * z, .1)], (n[0], 0, n[1]), ACCENT)
        M.bar(at(marks[0], e * (out + .02), .06), at(marks[-1], e * (out + .02), .06), .16, .1, K.ROLLED)


def _tower(M, at, I, a, high, half, foot=None, tiers=None, along=1.45):
    """Four legs that lean together, tied all round at every storey. `foot`: (a, v, h) of each leg's end, where they do not stand on the level."""
    ka, kv = I.S["lean"]
    top = I.S["girder"][1] - .32
    legs = {}
    for i in (-1, 1):
        for j in (-1, 1):
            legs[i, j] = (np.array([a + i * along, j * half, top - .4]), np.array([a + i * (along + ka * high), j * (half + kv * high), top - high]) if foot is None else np.array(foot[i, j], float))
    n = tiers or max(1, round(high / 7))
    for (i, j), (p, q) in legs.items():
        M.bar(at(*q), at(*p), .5, .5, K.BOX)
    for t in range(n + 1):
        f = t / n
        P = {k: q + (p - q) * f for k, (p, q) in legs.items()}
        for (k, l) in (((-1, -1), (-1, 1)), ((1, -1), (1, 1)), ((-1, -1), (1, -1)), ((-1, 1), (1, 1))):
            if t % 2 == 0 or n < 3:
                M.bar(at(*P[k]), at(*P[l]), .36, .36, K.OPEN)
            else:
                M.bar(at(*P[k]), at(*P[l]), .16, .16, K.ROLLED)
            if t < n:
                U = {m: q + (p - q) * (t + 1) / n for m, (p, q) in legs.items()}
                _cross(M, at, (P[k], U[k]), (P[l], U[l]), .2, K.ROLLED)
        if t % 2 == 0:
            _cross(M, at, (P[-1, -1], P[-1, 1]), (P[1, -1], P[1, 1]), .1)
    for i in (-1, 1):  # the cap the girder sits on
        M.bar(at(a + i * along, -half - .3, top - .2), at(a + i * along, half + .3, top - .2), .55, .5, K.BOX)
    for j in (-1, 1):
        M.bar(at(a - along - .3, j * half, top - .2), at(a + along + .3, j * half, top - .2), .55, .5, K.BOX)
    return {k: q for k, (p, q) in legs.items()}


def _upon(M, at, I):
    """What stands on the arch's back."""
    for q in I.S["posts"]:
        half = I.S["girder"][2]
        for e in (-1, 1):
            a = e * q
            if I.S.get("brackets"):  # Luís I: a pair of posts that flare into the rib
                h = float(I.lie("top", a))
                top = I.S["girder"][1]
                P = [(np.array([a, j * I.half(h), h + .2]), np.array([a, j * half, top])) for j in (-1, 1)]
                for f, t in P:
                    M.bar(at(*f), at(*t), .62, .5, K.BOX)
                    M.bar(at(f[0] - 1.3, f[1], float(I.lie("top", a - 1.3)) + .2), at(*(f + (t - f) * .3)), .3, .3, K.BOX)
                    M.bar(at(f[0] + 1.3, f[1], float(I.lie("top", a + 1.3)) + .2), at(*(f + (t - f) * .3)), .3, .3, K.BOX)
                _cross(M, at, P[0], P[1], .2, K.LACED)
                M.bar(at(*P[0][1]), at(*P[1][1]), .4, .5, K.LACED)
            else:
                foot = {}
                for i in (-1, 1):
                    for j in (-1, 1):
                        s = a + i * 2.0
                        foot[i, j] = I.on("top", s, j)
                _tower(M, at, I, a, 12, half, foot, 2, along=1.3)
    for q in I.S["touch"]:
        for e in (-1, 1):
            h = float(I.lie("top", e * q))
            for j in (-1, 1):
                if h < I.S["girder"][1]:
                    M.bar(at(e * q, j * I.half(h), h), at(e * q, j * I.S["girder"][2], I.S["girder"][1]), .5, .5, K.BOX)


def _hung(M, at, I):
    """The lower deck and the four frames it hangs by."""
    y, half, end = I.y, I.S["lower"][2] + .28, I.S["foot"] - 1.0
    for q in I.S["hangers"]:
        for e in (-1, 1):
            a = e * q
            h = float(I.lie("under", a))
            P = [(np.array([a, j * half, y - 1.0]), np.array([a, j * I.half(h), h])) for j in (-1, 1)]
            for f, t in P:
                M.bar(at(*f), at(*t), .42, .46, K.BOX)
            n = max(2, round((h - y - 5) / 8.5))
            H = np.linspace(y + 5.6, h - .4, n + 1)
            at_h = lambda j, g: P[j][0] + (P[j][1] - P[j][0]) * (g - P[j][0][2]) / (P[j][1][2] - P[j][0][2])
            for g0, g1 in zip(H, H[1:]):
                _cross(M, at, (at_h(0, g0), at_h(0, g1)), (at_h(1, g0), at_h(1, g1)), .16)
                M.bar(at(*at_h(0, g1)), at(*at_h(1, g1)), .18, .2, K.ROLLED)
            l, r = at_h(0, H[0]), at_h(1, H[0])  # over the road a latticed beam with a curved belly
            for k in range(8):
                f0, f1 = k / 8, (k + 1) / 8
                p, s = l + (r - l) * f0, l + (r - l) * f1
                M.bar(at(*p), at(*s), .14, .14, K.ROLLED)
                b0, b1 = (np.array([0, 0, -.45 - 1.1 * (2 * f - 1) ** 2]) for f in (f0, f1))
                M.bar(at(*(p + b0)), at(*(s + b1)), .14, .14, K.ROLLED)
                M.bar(at(*(p + (b0 if k % 2 else 0))), at(*(s + (0 if k % 2 else b1))), .07, .07, K.BAR)
    n = 2 * round(end / 2.25)
    A = np.linspace(-end, end, n + 1)
    for e in (-1, 1):
        for s, u in zip(A, A[1:]):
            M.bar(at(s, e * half, y + 1.95), at(u, e * half, y + 1.95), .42, .26, K.BOX, along=s + end)
            M.bar(at(s, e * half, y - .52), at(u, e * half, y - .52), .2, 1.1, K.BOX, along=s + end)
            M.bar(at(s, e * half, y - 1.1), at(u, e * half, y - 1.1), .46, .07, K.BOX, along=s + end)
            _cross(M, at, ((s, e * half, y + .02), (s, e * half, y + 1.85)), ((u, e * half, y + .02), (u, e * half, y + 1.85)), .13, K.BAR, .05)
        for s in A:
            M.bar(at(s, e * half, y + .02), at(s, e * half, y + 1.85), .12, .1, K.ROLLED)
    for i, s in enumerate(A[::2]):
        M.bar(at(s, -half, y - .7), at(s, half, y - .7), .24, .62, K.ROLLED)
    for v in (-2.4, 0, 2.4):
        M.bar(at(-end, v, y - .5), at(end, v, y - .5), .16, .4, K.ROLLED)
    quad(M, [at(-end, -half, y - .3), at(end, -half, y - .3), at(end, half, y - .3), at(-end, half, y - .3)], (0, -1, 0), ACCENT)


def _portal(M, at, a, half):
    """The wires of the trams hang from iron portals with curled brackets."""
    for e in (-1, 1):
        M.bar(at(a, e * half, 0), at(a, e * half, 6.4), .17, .17, K.BOX)
        t = np.linspace(0, math.pi / 2, 6)
        q = [(half - 1.7 * (1 - math.cos(k)), 4.4 + 1.75 * math.sin(k)) for k in t]
        for (v0, h0), (v1, h1) in zip(q, q[1:]):
            M.bar(at(a, e * v0, h0), at(a, e * v1, h1), .07, .07, K.ROLLED)
        for v, h, r in ((half - .42, 5.92, .32), (half - 1.05, 6.08, .2)):
            c = [(v + r * math.cos(k), h + r * math.sin(k)) for k in np.linspace(0, 2 * math.pi, 9)]
            for (v0, h0), (v1, h1) in zip(c, c[1:]):
                M.bar(at(a, e * v0, h0), at(a, e * v1, h1), .05, .05, K.ROLLED)
    M.bar(at(a, -half, 6.36), at(a, half, 6.36), .12, .16, K.ROLLED)


def _pylon(M, at, I, a, beds):
    """Granite, with an arch the lower road goes through; the arch's foot leans on it, and an iron tower stands on its top."""
    top = I.S["girder"][1] - .32 - 28.08
    road = I.y
    A, V, W = 3.8, 8.5, 3.6
    foot = min(beds + [road - 2.0]) - 1.0
    way = shapely.box(-W, foot - 1, W, road + 4.6).union(shapely.affinity.scale(shapely.Point(0, road + 4.6).buffer(1, 24), W, 2.6))
    wall = shapely.box(-V, foot, V, top - .1).difference(way)
    stone = _shade(I.S["granite"], 1.0)
    with wearing(M, BLANK=(K.STONE, stone, .46), TRIM=(K.STONE, _shade(stone, 1.06), WHOLE)):
        here = at.aside(a, 0)
        for e in (-1, 1):
            n = here.d * e
            pierced(M, lambda x, y, z, e=e: here(e * z, x, y), (n[0], 0, n[1]), wall, A, 0.0, BLANK)
            for i in range(17):  # wedge stones round the way through
                t = [math.pi * (i + g) / 17 for g in (.012, .988)]
                r = shapely.Polygon([(W * math.cos(k), road + 4.6 + 2.6 * math.sin(k)) for k in t] + [((W + .8) * math.cos(k), road + 4.6 + 3.4 * math.sin(k)) for k in t[::-1]])
                pierced(M, lambda x, y, z, e=e: here(e * z, x, y), (n[0], 0, n[1]), r, A + .05, A - .05, TRIM)
            for w, h, z in ((3.1, .82, .07), (2.85, .6, .1)):  # the slab with its name
                with wearing(M, TRIM=(K.STONE, "#c2bbae" if w < 3 else "#aaa192", WHOLE)):
                    pierced(M, lambda x, y, z, e=e: here(e * z, x, y), (n[0], 0, n[1]), shapely.box(-w, top - 4.4 - h, w, top - 4.4 + h), A + z, A - .02, TRIM)
        for g, h0, h1 in ((.22, top - .95, top - .72), (.45, top - .72, top - .4), (.3, top - .4, top)):
            block(M, here, -A - g, A + g, -V - g, V + g, h0, h1, TRIM, foot=True)
        for e in (-1, 1):  # what is left of a parapet round the iron's feet
            block(M, here, e * 3.1 - .35, e * 3.1 + .35, -5.6, 5.6, top, top + .35, TRIM)
            for i in (-1, 1):
                block(M, here, i * 2.35 - .75, i * 2.35 + .75, e * 4.35 - .75, e * 4.35 + .75, top, top + .62, TRIM)


def _hoops(M, at, S):
    """The wire of an electric line hangs from narrow hoops over the towers, and over the arch between them."""
    far = max(a for a, _ in S["towers"])
    marks = sorted({a for a, _ in S["towers"]} | {-far / 3, far / 3})
    w = S["half"] - .12
    line = [(-w, 0.0), (-w, 2.6)] + [(-w * math.cos(k), 2.6 + 4.2 * math.sin(k)) for k in np.linspace(0, math.pi, 13)[1:-1]] + [(w, 2.6), (w, 0.0)]
    for a in marks:
        for (v0, h0), (v1, h1) in zip(line, line[1:]):
            M.bar(at(a, v0, h0), at(a, v1, h1), .15, .15, K.BOX)
        M.bar(at(a, 0, 6.8), at(a, 0, 5.2), .05, .05, K.ROD)
    marks = [S["ends"][0] - 40, *marks, S["ends"][1] + 30]
    for a0, a1 in zip(marks, marks[1:]):
        q = np.linspace(0, 1, 9)
        for u0, u1 in zip(q, q[1:]):
            p0, p1 = (at(a0 + (a1 - a0) * u, 0, 6.5 - 4 * .9 * u * (1 - u)) for u in (u0, u1))
            M.bar(p0, p1, .016, .016, K.ROPE)
        M.bar(at(a0, 0, 5.2), at(a1, 0, 5.2), .013, .013, K.ROPE)


def _pier(M, at, I, ground, a0, a1, top) -> bool:
    """One pier of masonry under a tower and the arch's foot beside it, with an arched way through it where it is high enough."""
    V = I.half(I.S["under"][1]) + 1.6
    low = min(ground(a, v) for a in (a0, a1) for v in (-9, 0, 9)) - 1.5
    high, mid, W = top - .7, (a0 + a1) / 2, (a1 - a0) * .21
    out = .035 * (high - low)
    wall = shapely.Polygon([(a0 - out, low), (a1 + out, low), (a1, high), (a0, high)])
    if high - low > 9:
        rise = high - 2.4 - W
        wall = wall.difference(shapely.box(mid - W, low - 1, mid + W, rise).union(shapely.Point(mid, rise).buffer(W, 16)))
    here = at.aside(0, 0)
    with wearing(M, BLANK=(K.STONE, I.S["granite"], .5), TRIM=(K.STONE, _shade(I.S["granite"], 1.06), WHOLE)):
        for e in (-1, 1):
            pierced(M, lambda x, y, z, e=e: here(x, e * z, y), (here.n[0] * e, 0, here.n[1] * e), wall, V, 0.0, BLANK)
        block(M, here, a0 - .3, a1 + .3, -V - .3, V + .3, high, top, TRIM, foot=True)
    return True


def _footing(M, at, I, ground, legs, floor=-1e9):
    """Masonry under a tower's feet, down into the ground or onto the pier it stands on."""
    q = np.array(list(legs.values()))
    a0, a1, v0, v1, h = q[:, 0].min() - 1, q[:, 0].max() + 1, q[:, 1].min() - 1, q[:, 1].max() + 1, q[:, 2].min()
    low = max(min(ground(a, v) for a in (a0, a1) for v in (v0, v1)) - 1.0, floor)
    here = at.aside(0, 0)
    with wearing(M, BLANK=(K.STONE, I.S["granite"], .5), TRIM=(K.STONE, _shade(I.S["granite"], 1.06), WHOLE)):
        if h - .3 > low:
            loft(M, here, [(a0 - .04 * (h - low), v0 - .04 * (h - low)), (a1 + .04 * (h - low), v0 - .04 * (h - low)), (a1 + .04 * (h - low), v1 + .04 * (h - low)), (a0 - .04 * (h - low), v1 + .04 * (h - low))], low,
                 [(a0, v0), (a1, v0), (a1, v1), (a0, v1)], h - .5, BLANK)
            block(M, here, a0 - .2, a1 + .2, v0 - .2, v1 + .2, h - .5, h, TRIM, foot=True)


def ironarch(M, b, where, rng):
    from . import spans
    S = SHAPES[b.more["arch"]]
    I = _Iron(S, b.more.get("under"))
    at = Place(b, b.length / 2, y=b.more["level"])
    at.c, at.d = np.asarray(b.more["mid"], float), np.asarray(b.more["way"], float)
    at.n = np.array([-at.d[1], at.d[0]])
    along, *beds = b.more["beds"]

    def ground(a, v):
        return float(np.interp(v, (-9, 0, 9), [np.interp(a, along, q) for q in beds]))

    _arch(M, at, I)
    marks = _girder(M, at, I)
    if S.get("brackets"):
        _edges(M, at, I, marks)
        for a in np.arange(S["ends"][0] + 12, S["ends"][1] - 5, 24.4):
            _portal(M, at, float(a), S["half"] - .12)
    _upon(M, at, I)
    low, half = S["girder"][1] - .32, S["girder"][2]
    for a, high in S["towers"]:
        far = low - (ground(a, 0) + 1.2)
        on_pylon = S.get("pylons") and abs(abs(a) - S["pylons"]) < 1
        h = high if on_pylon else min(high, far) if high else far
        if h < 3:
            continue
        legs = _tower(M, at, I, a, h, half)
        if S.get("hoops") and high:  # one pier for it and the arch
            q = [k[0] for k in legs.values()]
            floor = -65.6
            _pier(M, at, I, ground, *((S["foot"] - 3.2, max(q) + 1.6) if a > 0 else (min(q) - 1.6, 3.2 - S["foot"])), floor)
            _footing(M, at, I, ground, legs, floor)
        elif not on_pylon:
            _footing(M, at, I, ground, legs)
    for a in (-S["pylons"], S["pylons"]) if S.get("pylons") else ():
        _pylon(M, at, I, a, [ground(a + i, j) for i in (-4, 4) for j in (-8, 8)])
    if S.get("lower"):
        _hung(M, at, I)
    else:
        for e in (-1, 1):  # the arch's own feet
            h, v = S["under"][1], I.half(S["under"][1])
            _footing(M, at, I, ground, {(i, j): (e * S["foot"] + i * 1.6, j * v, h - .5) for i in (-1, 1) for j in (-1, 1)}, -65.6 if S.get("hoops") else -1e9)
    with wearing(M, BLANK=(K.STONE, S["granite"], .5), TRIM=(K.STONE, _shade(S["granite"], 1.06), WHOLE)):
        for a in S["piers"]:
            bed = min(ground(a, v) for v in (-3, 0, 3)) - 1
            if low - bed > 1.2:
                block(M, at, a - 1.6, a + 1.6, -3.4, 3.4, bed, low - .6, BLANK, top=False)
                block(M, at, a - 1.95, a + 1.95, -3.75, 3.75, low - .6, low - .05, TRIM, foot=True)
        for e, a, z in zip((-1, 1), S["ends"], b.more["iron"]):  # the girder ends against granite, and what is left of the way goes over arches of it
            more = max(e * (z - a), 0)
            solid = more + .5 if more < 25 else 4.0
            bed = min(ground(a + e * k, v) for v in (-4, 0, 4) for k in (0, solid)) - 1
            wide = max(S["half"], half + .6) + .1
            block(M, at, *sorted((a, a + e * solid)), -wide, wide, min(bed, low - .5), -.12, BLANK)
            block(M, at, *sorted((a - e * 1.2, a + e * .01)), -wide, wide, min(bed, low - .5), low - .02, BLANK)
            if more >= 25:
                s0, s1 = sorted(float((at.c + at.d * q - b.c[0]) @ (b.c[-1] - b.c[0])) / b.length for q in (a + e * solid, z))
                k = (b.s >= s0) & (b.s <= s1)
                part = replace(b, s=b.s[k] - b.s[k][0], c=b.c[k], n=b.n[k], half=b.half[k], y=b.y[k], low=b.low[k], more={"span": 15.0, "rail": "parapet"}, kind="arch", strips=None)
                spans.arch(M, part, where, rng)
    if b.more.get("paved"):
        with wearing(M, ACCENT=(K.PLATE, "#c9a63a", 0)):  # the yellow line walkers keep behind
            for e in (-1, 1):
                M.bar(at(S["ends"][0], e * 2.95, .006), at(S["ends"][1], e * 2.95, .006), .12, .012, K.HEWN)
        with wearing(M, ACCENT=(K.PLATE, "#2d3134", 0)):
            for a in np.arange(S["ends"][0] + 2, S["ends"][1] - 1, 2.05 * 1.5):
                for e in (-1, 1):
                    M.bar(at(a, e * 3.12, 0), at(a, e * 3.12, .92), .13, .13, K.ROD)
    if S.get("hoops"):
        _hoops(M, at, S)
    spans.railing(M, b, "bars")

"""Roman amphitheatres, whole or in ruins: rings of arches round an oval, a slope of seats within, cellars under the sand.

They are all one plan. Bays of equal length run round the outer oval; from every pier a wall runs inward to the arena, and each ring
of arches, corridor and block of seats is cut by those same lines. So one description builds the Colosseum, Verona, Nimes, Arles or
Pula, and only its sizes, how many bays and storeys it has, and what is left of it differ (`words` has them all):

    {"is": "amphitheatre", "of": "stone", "colour": "#c2b294", "size": [188.6, 155.6], "arena": [83, 48], "bays": 80,
     "storeys": [10.5, 11.85, 11.65], "attic": 13.9, "arch": [4.2, 7.05], "rings": [13, 24, 36], "front": [150, 200], "seats": 0, ...}

Degrees start at the thing's right and go clockwise from above, as for every round part. What time took is drawn from the bays'
own numbers, so it is the same ruin each time.
"""

from __future__ import annotations

import math

import numpy as np

from . import kit as K
from . import ornament as o
from .buildings import BLANK, TRIM

ORDERS = ("doric", "ionic", "corinthian")
LETTERS = dict(P="60253", I="17", V="072", S="203586", X="08 26", O="02860", N="6082", T="02 17", M="60428", A="618 35")  # strokes from point to point of three by three, counted from above on the left

MOST = 210_000  # triangles: more than any other part may come to, for it is a whole building in one word


def words(number, several, among, colour, size) -> tuple[dict, dict]:
    """What it must say and what else it may."""
    yes = among(True, False)

    def storeys(v):
        from .earth import No
        if not isinstance(v, list) or not 1 <= len(v) <= 4:
            raise No("is a list of 1 to 4 heights")
        return [number(2, 20)(q) for q in v]
    arc = several(number(-360, 720), number(1, 360))

    def arcs(v):
        from .earth import No
        if not isinstance(v, list) or len(v) > 12:
            raise No("is a list of at most 12 pairs, where each begins and how far it goes round")
        return [arc(q) for q in v]
    return ({"size": several(number(30, 300), number(25, 300)), "arena": several(number(15, 150), number(10, 120)), "bays": number(24, 120, True), "storeys": storeys},
            {"at": several(number(-400, 400), number(-400, 400)), "attic": number(0, 20), "arch": several(number(1, 10), number(2, 15)), "rings": several(number(3, 40), number(4, 70), number(5, 90)),
             "front": arc, "inner": number(2, 60), "seats": number(0, 1), "cellars": number(0, 12), "gates": yes, "core": colour, "order": yes,
             "vaults": arcs, "ruin": number(0, 1), "ends": several(among("cut", "steps", "rake"), among("cut", "steps", "rake"))})


def _noise(seed: int, n: int, m: int = 1) -> np.ndarray:
    """0 to 1 for each of n bays (and m things in each)."""
    return np.random.default_rng(seed).random((n, m))


class Arena:
    def __init__(self, M: K.Kit, p: dict):
        self.M, self.p = M, p
        self.stuff = M.wear[BLANK]
        colour = p["colour"]
        self.stone = self.stuff
        self.pale = (self.stuff[0], _tint(colour, 1.03), self.stuff[2])
        self.dark = (self.stuff[0], _tint(colour, .86), self.stuff[2])
        self.shade = (self.stuff[0], _mix(colour, "#2a231b", .62), 5.1)
        core = p.get("core") or _tint(colour, .74, warm=.08)
        self.core = (K.BRICK, core, .075)  # what the stone was only the skin of
        self.brick = (K.BRICK, _mix(_mix(core, "#8d7060", .35), _mix(core, _tint(colour, .62), .55), .5), .06)  # and the duller brick of the masons who propped it two centuries ago
        self.ochre = (K.BRICK, _mix(core, _tint(colour, .92), .58), .06)  # what was put up again, in brick rubbed smooth and washed over
        self.rough = (K.RUBBLE, _mix(core, "#8c8578", .62), .22)  # and the poured vaults under the seats
        self.poured = (K.CONCRETE, _mix(core, "#8c8578", .66), 0)  # the vaults over its corridors, from below
        self.n = n = int(p["bays"])
        (a, b), (c, d) = (np.array(p[k], float) / 2 for k in ("size", "arena"))
        self.a, self.b, self.c, self.d = a, b, c, d
        self.at = np.array(p.get("at", (0, 0)), float)
        # bays of equal length round the outer oval; the middle of the first lies on its long axis, where a gate is
        t = np.linspace(0, o.TAU, 20001)
        q = np.column_stack([a * np.cos(t), b * np.sin(t)])
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        self.long = s[-1] / n
        self.t = np.interp((np.arange(n) - .5) * self.long % s[-1], s, t)
        O = np.column_stack([a * np.cos(self.t), b * np.sin(self.t)])
        N = np.column_stack([np.cos(self.t) / a, np.sin(self.t) / b])
        N /= np.hypot(*N.T)[:, None]
        # each pier's own line goes in as the outer wall faces, and ends where it meets the arena
        A, B, C = (N[:, 0] / c) ** 2 + (N[:, 1] / d) ** 2, -2 * (O[:, 0] * N[:, 0] / c ** 2 + O[:, 1] * N[:, 1] / d ** 2), (O[:, 0] / c) ** 2 + (O[:, 1] / d) ** 2 - 1
        disc = B * B - 4 * A * C
        far = np.where(disc > 0, (-B - np.sqrt(np.maximum(disc, 0))) / (2 * A), np.hypot(*(O - np.column_stack([c * np.cos(self.t), d * np.sin(self.t)])).T))
        J = np.where(disc[:, None] > 0, O - N * far[:, None], np.column_stack([c * np.cos(self.t), d * np.sin(self.t)]))
        self.O, self.J, self.D = O + self.at, J + self.at, far
        self.deep = float(np.median(far))
        self.deg = np.degrees(np.unwrap(np.arctan2(O[:, 1], O[:, 0])))

    # ---------------------------------------------------------------------------------------- where things lie
    def q(self, k: float, s: float) -> np.ndarray:
        """On the line of pier k, s metres in from the outer face (counted as on the mean line); 3.5 is halfway from pier 3 to pier 4."""
        i = math.floor(k)
        part, i = k - i, i % self.n
        here = self.O[i] + (self.J[i] - self.O[i]) * (s / self.deep)
        return here if not part else here * (1 - part) + self.q(i + 1, s) * part

    def mid(self, k: int) -> float:
        i, j = k % self.n, (k + 1) % self.n
        v = np.array(self.O[i] + self.O[j]) / 2 - self.at
        return math.degrees(math.atan2(v[1], v[0])) % 360

    def within(self, k: int, arc) -> bool:
        return arc is None or (self.mid(k) - arc[0]) % 360 <= arc[1]

    def wear(self, look, trim=None) -> None:
        self.M.wear = {BLANK: look, TRIM: trim or look}

    # ---------------------------------------------------------------------------------------- pieces of a bay
    def quad(self, pts, away) -> None:
        o.pane(self.M, pts, BLANK, away)

    def arched(self, k: int, s0: float, s1: float, y0: float, y1: float, wide: float, foot: float, tall: float, n: int = 10, ring=(.55, .1), flat: bool = False, back=None, top=None, wedges: int = 0, bite: float = 0, impost: float = 0) -> None:
        """One bay of a ring of piers: a wall from s0 to s1 with an arch through it. `top` gives its upper edge at both ends when it is broken.
        `bite` is how deep whole stones are gone from its edges, out of one arch in three, and never the same ones: the curve itself stays true.
        `impost` is how far the moulded stones jut out that the arch springs from; they turn the corner and run through the opening."""
        a, b, a2, b2 = self.q(k, s0), self.q(k + 1, s0), self.q(k, s1), self.q(k + 1, s1)
        L = math.hypot(*(b - a))
        wide = min(wide, L * .8)
        r = wide / 2
        ya, yb = top or (y1, y1)
        f = lambda u, w: (a + (b - a) * (.5 + u / L)) * (1 - w) + (a2 + (b2 - a2) * (.5 + u / L)) * w
        P = lambda u, y, w: (float((q := f(u, w))[0]), y, float(q[1]))
        edge = lambda u: ya + (yb - ya) * (.5 + u / L)
        spring = foot + tall - (0 if flat else r)
        turns = np.linspace(math.pi, 0, n + 1)
        round_ = lambda q: [(q * math.cos(t), spring + q * math.sin(t)) for t in turns]
        arc = [(-r, spring), (r, spring)] if flat else round_(r)
        hood = ring and not flat
        rb = min(r + ring[0] * .72, L / 2 - .02) if hood else r  # behind the moulding of its head the wall need not begin before that
        big = arc if flat else round_(rb)
        # which of its stones are gone: of the head's wedges, and of the courses of its jambs
        each, gone, out = max(n // wedges, 1) if wedges else 1, set(), min(bite * 1.7, (s1 - s0) * .4) / (s1 - s0)
        courses = {-1: [(foot, spring, 0.0, 0.0)], 1: [(foot, spring, 0.0, 0.0)]}
        if bite and hood and wedges:
            rng = np.random.default_rng(int(k) * 31 + int(y0 * 10))
            if rng.random() < .36:
                first = int(rng.integers(0, wedges - 1))
                gone = {i for q in range(first, first + int(rng.integers(1, 3))) for i in range(q * each, (q + 1) * each)}
            for e in (-1, 1):
                many = max(int((spring - .6 - foot) / .50), 2)
                ys = np.linspace(foot, spring - .55, many + 1)
                ys[1:-1] += rng.uniform(-.17, .17, many - 1)
                worse = .62 if rng.random() < .36 else .10  # one arch in three is badly bitten, most of all low down
                lost = rng.random(many) < worse * np.linspace(1.25, .35, many)
                cut = []
                for i in range(many):  # a stone gone whole, or a corner broken off it
                    c = float(np.clip(rng.lognormal(math.log(.62), .55), .2, 1.9) * bite) if lost[i] else 0.0
                    kind = rng.random()
                    cut.append((float(ys[i]), float(ys[i + 1]), c * (0 if c and kind < .34 else rng.uniform(.75, 1)), c * (0 if c and kind > .66 else rng.uniform(.75, 1))))
                cut.append((float(ys[-1]), spring, 0.0, 0.0))
                courses[e] = []
                for c in cut:  # those that stand whole are one face
                    if courses[e] and not (c[2] or c[3]) and not (courses[e][-1][2] or courses[e][-1][3]):
                        courses[e][-1] = (courses[e][-1][0], c[1], 0.0, 0.0)
                    else:
                        courses[e].append(c)
        for w, other in ((0.0, 1.0), (1.0, 0.0)):
            if w and back is not None:
                self.M.wear, kept = back, self.M.wear
            away = lambda u, y: P(u, y, other)
            line, q = (big, rb) if not w else (arc, r)
            for e in (-1, 1):  # its piers
                u0 = e * L / 2
                for v0, v1, c, g in ([(y0, foot, 0.0, 0.0)] if foot > y0 + .02 else []) + (courses[e] if not w else [(foot, spring, 0.0, 0.0)]):
                    self.quad([P(u0, v0, w), P(e * (r + c), v0, w), P(e * (r + g), v1, w), P(u0, v1, w)], away((u0 + e * r) / 2, (v0 + v1) / 2))
                self.quad([P(u0, spring, w), P(e * q, spring, w), P(e * q, edge(e * q), w), P(u0, edge(u0), w)], away((u0 + e * q) / 2, (spring + y1) / 2))
            for (u0, v0), (u1, v1) in zip(line, line[1:]):
                self.quad([P(u0, v0, w), P(u1, v1, w), P(u1, edge(u1), w), P(u0, edge(u0), w)], away((u0 + u1) / 2, (v0 + y1) / 2))
            if foot > y0 + .02:
                self.quad([P(-r, y0, w), P(r, y0, w), P(r, foot, w), P(-r, foot, w)], away(0, (y0 + foot) / 2))
            if w and back is not None:
                self.M.wear = kept
        # the cheeks of the opening, its soffit, its sill, and the top of the wall
        for e in (-1, 1):
            for v0, v1, c, g in courses[e]:
                w = out * min(max(c, g) / max(bite, .01), 1) if c or g else 0.0
                mid = P(0, (v0 + v1) / 2, .5)
                facing = lambda pts: self.quad(pts, tuple(2 * np.mean(pts, 0) - np.array(mid)))
                facing([P(e * r, v0, w), P(e * r, v1, w), P(e * r, v1, 1), P(e * r, v0, 1)])
                if c or g:  # where a stone is gone from the corner: what stood behind it, beside it, over and under it
                    whole = min(c, g) > .01
                    face = [P(e * r, v0, w), P(e * (r + c), v0, w), P(e * (r + g), v1, w), P(e * r, v1, w)]
                    self.quad(face if whole else [face[0], face[2] if g > c else face[1], face[3]], P(e * r, v0, 1))
                    facing([P(e * (r + c), v0, 0), P(e * (r + g), v1, 0), P(e * (r + g), v1, w), P(e * (r + c), v0, w)])
                    for v, d, far in ((v0, c, v0 - 1), (v1, g, v1 + 1)):
                        if d > .01:
                            self.quad([P(e * r, v, 0), P(e * (r + d), v, 0), P(e * (r + d), v, w), P(e * r, v, w)], P(e * r, far, w))
        c = P(0, spring - .01, .5)
        inward = lambda pts: self.quad(pts, tuple(2 * np.mean(pts, 0) - np.array(c)))
        for i, ((u0, v0), (u1, v1)) in enumerate(zip(arc, arc[1:])):
            w = out if i in gone else 0
            inward([P(u0, v0, w), P(u1, v1, w), P(u1, v1, 1), P(u0, v0, 1)])
            if i in gone:
                (p0, q0), (p1, q1) = big[i], big[i + 1]
                self.quad([P(u0, v0, w), P(u1, v1, w), P(p1, q1, w), P(p0, q0, w)], P(u0, v0, 1))
                inward([P(p0, q0, 0), P(p1, q1, 0), P(p1, q1, w), P(p0, q0, w)])
                for j, (g0, h0), (g1, h1), (g2, h2) in ((i - 1, arc[i], big[i], arc[i + 1]), (i + 1, arc[i + 1], big[i + 1], arc[i])):
                    if j not in gone:  # the side of the next wedge, which still stands
                        x, z = self._plan(k, s0, g0, ring[1]), self._plan(k, s0, g1, ring[1])
                        self.quad([(x[0], h0, x[1]), (z[0], h1, z[1]), P(g1, h1, w), P(g0, h0, w)], P(g0 * 2 - g2, h0 * 2 - h2, w / 2))
        if foot > y0 + .02:
            self.quad([P(-r, foot, 0), P(r, foot, 0), P(r, foot, 1), P(-r, foot, 1)], P(0, foot - 1, .5))
        self.quad([P(-L / 2, ya, 0), P(L / 2, yb, 0), P(L / 2, yb, 1), P(-L / 2, ya, 1)], P(0, min(ya, yb) - 5, .5))
        if hood:  # the moulding round its head, and the stones the arch springs from
            wide_, proud = ring
            R = r + wide_
            for r0, r1, lift in ((r, r + wide_ * .72, proud), (r + wide_ * .72, R, proud * 1.9)):  # a flat band and a lip round it
                hold = lambda u, y: self._proud(k, s0, u, y, lift)
                low, high = round_(r0), round_(r1)
                for i, ((p0, p1), (q0, q1)) in enumerate(zip(zip(low, low[1:]), zip(high, high[1:]))):
                    if i in gone:
                        continue
                    self.quad([hold(*p0), hold(*p1), hold(*q1), hold(*q0)], P(0, spring, 1))
                    m = P((q0[0] + q1[0]) / 2 * .8, spring + ((q0[1] + q1[1]) / 2 - spring) * .8, .02)
                    if r1 == R:
                        self.quad([hold(*q0), hold(*q1), P(*q1, 0), P(*q0, 0)], m)
                    self.quad([hold(*p0), hold(*p1), P(*p1, 0), P(*p0, 0)], tuple(2 * np.array(P((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, .02)) - np.array(m)))
            if wedges:  # the joints between its stones
                kept, self.M.wear = self.M.wear, {BLANK: self.shade, TRIM: self.shade}
                for i, t in list(enumerate(np.linspace(math.pi, 0, wedges + 1)))[1:-1]:
                    if i * each in gone or i * each - 1 in gone:
                        continue
                    c_, s_ = math.cos(t), math.sin(t)
                    at = lambda q, w: self._proud(k, s0, c_ * q - s_ * w, spring + s_ * q + c_ * w, proud + .004)
                    self.quad([at(r, -.011), at(r, .011), at(r + wide_ * .72, .011), at(r + wide_ * .72, -.011)], P(0, spring, 1))
                self.M.wear = kept
                if impost > .2 and self.p.get("ruin", 0):  # behind the moulding the wedges run on into the wall, some longer and some shorter: each one stone by itself
                    lot, body = np.random.default_rng(int(k) * 17 + int(y0 * 10)), kept[BLANK]
                    t_ = np.linspace(math.pi, 0, wedges + 1)
                    for t0, t1 in zip(t_[1:-2], t_[2:-1]):
                        far = r * lot.uniform(1.44, 1.72)
                        far = min(far, *((y1 - spring - (y1 - y0) * .215) / max(math.sin(v), .05) for v in (t0, t1)), *((L / 2 - self.long * .085) / max(abs(math.cos(v)), .05) for v in (t0, t1)))
                        if far < R + .06:
                            continue
                        self.M.wear = {BLANK: (body[0], _tint(body[1], lot.uniform(.92, 1.05), lot.uniform(0, .02)), 5.1)}
                        g = .012 / far
                        self.quad([self._proud(k, s0, q * math.cos(v), spring + q * math.sin(v), .012) for q, v in ((R, t0 - g), (far, t0 - g), (far, t1 + g), (R, t1 + g))], P(0, spring, 1))
                    self.M.wear = kept
            tiers = ((.50, .30, .45), (.30, 0, 1)) if impost else ((.42, 0, 1),)
            for low, high, much in tiers:
                far = (impost or proud * 1.5) * much
                for e in (-1, 1):
                    u0, u1 = sorted((e * (r - (far * .8 if impost else .06)), e * (L / 2 if impost else R + .08)))
                    deep = (s1 - s0) if impost else .3
                    self.block([self._plan(k, s0, u0, far), self._plan(k, s0, u1, far), self._plan(k, s0, u1, -deep), self._plan(k, s0, u0, -deep)], spring - low, spring - high, under=True)

    def _frame(self, k: int, s: float):
        a, b = self.q(k, s), self.q(k + 1, s)
        L = math.hypot(*(b - a))
        d = (b - a) / L
        n = np.array([d[1], -d[0]])
        return a, b, L, d, n if n @ (a - self.q(k, s + 1)) > 0 else -n

    def _plan(self, k: int, s: float, u: float, proud: float) -> tuple[float, float]:
        a, b, L, d, n = self._frame(k, s)
        v = (a + b) / 2 + d * u + n * proud
        return float(v[0]), float(v[1])

    def _proud(self, k: int, s: float, u: float, y: float, proud: float):
        x, z = self._plan(k, s, u, proud)
        return x, y, z

    def block(self, plan, y0: float, y1: float, top=None, under: bool = False) -> None:
        """Any four corners raised; `top` gives each corner a height of its own. `under`: it is seen from below as well."""
        c = np.mean(plan, 0)
        t = top or [y1] * len(plan)
        for i in range(len(plan)):
            j = (i + 1) % len(plan)
            (x0, z0), (x1, z1) = plan[i], plan[j]
            if t[i] - y0 > 1e-3 or t[j] - y0 > 1e-3:
                self.quad([(x0, y0, z0), (x1, y0, z1), (x1, t[j], z1), (x0, t[i], z0)], (c[0], (y0 + y1) / 2, c[1]))
        self.quad([(x, h, z) for (x, z), h in zip(plan, t)], (c[0], y0 - 9, c[1]))
        if under:
            self.quad([(x, y0, z) for x, z in plan], (c[0], y0 + 9, c[1]))

    def solid(self, k: int, s0: float, s1: float, y0: float, tops, hole=None, back=None) -> None:
        """One bay of wall, with a square hole or none, its upper edge a row of heights: broken as it stands. hole: (across, up, middle's height)."""
        a, b = self.q(k, s0), self.q(k + 1, s0)
        L = math.hypot(*(b - a))
        P = lambda u, y, w: (*(lambda v: (float(v[0]), y, float(v[1])))((self.q(k, s0) * (1 - u) + self.q(k + 1, s0) * u) * (1 - w) + (self.q(k, s1) * (1 - u) + self.q(k + 1, s1) * u) * w),)
        m = len(tops)
        cut = [i / m for i in range(m + 1)]
        lo = min(tops)
        if hole:
            hw, hh, hy = hole[0] / 2 / L, hole[1] / 2, hole[2]
            v = [y0, hy - hh, hy + hh]
            if v[2] > lo - .2:
                hole = None
        for w, other in ((0.0, 1.0), (1.0, 0.0)):
            if w and back is not None:
                self.M.wear, kept = back, self.M.wear
            if hole:
                self.quad([P(0, y0, w), P(1, y0, w), P(1, v[1], w), P(0, v[1], w)], P(.5, v[1] - .1, other))
                self.quad([P(0, v[1], w), P(.5 - hw, v[1], w), P(.5 - hw, v[2], w), P(0, v[2], w)], P(.2, hy, other))
                self.quad([P(.5 + hw, v[1], w), P(1, v[1], w), P(1, v[2], w), P(.5 + hw, v[2], w)], P(.8, hy, other))
                self.quad([P(0, v[2], w), P(1, v[2], w), P(1, lo, w), P(0, lo, w)], P(.5, lo - .1, other))
            else:
                self.quad([P(0, y0, w), P(1, y0, w), P(1, lo, w), P(0, lo, w)], P(.5, (y0 + lo) / 2, other))
            for i, t in enumerate(tops):
                if t > lo + .01:
                    self.quad([P(cut[i], lo, w), P(cut[i + 1], lo, w), P(cut[i + 1], t, w), P(cut[i], t, w)], P((cut[i] + cut[i + 1]) / 2, lo + .01, other))
            if w and back is not None:
                self.M.wear = kept
        if hole:
            c = P(.5, hy, .5)
            for e in ((.5 - hw, v[1], .5 - hw, v[2]), (.5 + hw, v[1], .5 + hw, v[2]), (.5 - hw, v[1], .5 + hw, v[1]), (.5 - hw, v[2], .5 + hw, v[2])):
                pts = [P(e[0], e[1], 0), P(e[2], e[3], 0), P(e[2], e[3], 1), P(e[0], e[1], 1)]
                self.quad(pts, tuple(2 * np.mean(pts, 0) - c))
        for i, t in enumerate(tops):
            self.quad([P(cut[i], t, 0), P(cut[i + 1], t, 0), P(cut[i + 1], t, 1), P(cut[i], t, 1)], P(.5, y0, .5))
            for j, e in ((i - 1, cut[i]), (i + 1, cut[i + 1])):
                if 0 <= j < m and tops[j] < t - .01:
                    self.quad([P(e, tops[j], 0), P(e, t, 0), P(e, t, 1), P(e, tops[j], 1)], P((cut[i] + cut[i + 1]) / 2, t, .5))

    def end(self, k: int, s0: float, s1: float, y0: float, y1: float, before: bool) -> None:
        """The cut end of a ring, where the next bay is gone."""
        a, b = self.q(k, s0), self.q(k, s1)
        c = self.q(k + (1 if before else -1), (s0 + s1) / 2)
        self.quad([(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], (c[0], (y0 + y1) / 2, c[1]))

    def slope(self, k: int, s0: float, s1: float, y0: float, y1: float, thick: float, rough: float) -> None:
        """A poured vault that has lost its marble: from s0 in to s1 it falls in the worn steps the seats lay on, whole pieces of them broken out, its edge thick and ragged."""
        lot = np.random.default_rng(900 + k * 7 + int(s0))
        across, deep = 4, max(int(round((s1 - s0) / 1.25)), 4)
        at = lambda i, j: (1 - i / across) * self.q(k, s0 + (s1 - s0) * j / deep) + i / across * self.q(k + 1, s0 + (s1 - s0) * j / deep)
        H = np.zeros((deep, across))
        sunk = np.convolve(lot.random(across + 2), np.ones(3) / 3, "valid")
        for j in range(deep):  # a step a row; along it lengths of two or three cells are gone, a hand deep to knee deep
            lost, i = 0.0, 0
            while i < across:
                run = int(lot.integers(1, 4))
                lost = 0.0 if lot.random() < .5 else lot.uniform(.10, .42) * (1 + rough)
                H[j, i:i + run] = -lost
                i += run
            H[j] += y0 + (y1 - y0) * (j + .5) / deep + lot.uniform(-.06, .06, across) - .35 * rough * sunk
        ragged = lot.integers(0, 3, across) if rough > .6 else lot.integers(0, 2, across)
        for i in range(across):
            last = deep - int(ragged[i])
            for j in range(last):
                a, b, c, d = at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)
                h, m = H[j, i], (a + c) / 2
                tip = lot.uniform(-.07, .07, 4)
                self.quad([(v[0], h + t, v[1]) for v, t in zip((a, b, c, d), tip)], (m[0], h - 9, m[1]))
                for (p, t0), (q, t1), low in (((d, tip[3]), (c, tip[2]), H[j + 1, i] if j + 1 < last else y0 + (y1 - y0) * (j + 1) / deep - thick), ((b, tip[1]), (c, tip[2]), H[j, i + 1] if i + 1 < across and j < deep - ragged[i + 1] else h - thick), ((a, tip[0]), (d, tip[3]), H[j, i - 1] if i and j < deep - ragged[i - 1] else h - thick)):
                    if h - low > .09:
                        self.quad([(p[0], low - .15, p[1]), (q[0], low - .15, q[1]), (q[0], h + t1, q[1]), (p[0], h + t0, p[1])], (m[0], h - .3, m[1]))
        P = [(*(v := self.q(j, e))[:1], h - thick, v[1]) for j, e, h in ((k, s0, y0), (k + 1, s0, y0), (k + 1, s1, y1), (k, s1, y1))]
        c = np.mean(P, 0)
        self.quad(P, tuple(c + [0, 9, 0]))

    def floor(self, k: int, s0: float, s1: float, y: float, thick: float = .5, top=None) -> None:
        """A bay of a floor, a vault or a slope from s0 to s1; `top` the height at its inner edge if it falls."""
        y2 = y if top is None else top
        a, b, c, d = self.q(k, s0), self.q(k + 1, s0), self.q(k + 1, s1), self.q(k, s1)
        up = [(a[0], y, a[1]), (b[0], y, b[1]), (c[0], y2, c[1]), (d[0], y2, d[1])]
        dn = [(x, h - thick, z) for x, h, z in up]
        mid = np.mean(up, 0)
        self.quad(up, tuple(mid - [0, 9, 0]))
        self.quad(dn, tuple(mid + [0, 9, 0]))
        for i, j in ((0, 1), (2, 3), (1, 2), (3, 0)):
            self.quad([dn[i], dn[j], up[j], up[i]], tuple(mid - [0, thick / 2, 0]))

    def vault(self, k: int, s0: float, s1: float, crown: float, rise: float, top: float | None = None, ends=()) -> None:
        """A bay of a corridor's poured vault, curved from wall to wall: `crown` is its height, `rise` how far it comes down to either side.
        `top` lays a floor on it; `ends` are the piers' lines (0, 1) where it breaks off and its thickness is seen."""
        many, across = 8, 1
        turn = np.linspace(math.pi, 0, many + 1)
        s = (s0 + s1) / 2 + (s1 - s0) / 2 * np.cos(turn)
        y = crown - rise + rise * np.sin(turn)
        Q, N, U = np.zeros((many + 1, across + 1, 3)), np.zeros((many + 1, across + 1, 3)), np.zeros((many + 1, across + 1, 2))
        way, far = np.r_[0, np.cumsum(np.hypot(np.diff(s), np.diff(y)))], self.long * (1 - (s0 + s1) / 2 / self.deep * .45)
        for i in range(across + 1):
            a, b = (self.q(k, e) * (1 - i / across) + self.q(k + 1, e) * i / across for e in (s0, s1))
            d = (b - a) / math.hypot(*(b - a))
            for j in range(many + 1):
                at = a + (b - a) * (s[j] - s0) / (s1 - s0)
                Q[j, i] = at[0], y[j], at[1]
                lean = np.array([-math.cos(turn[j]) * rise, -math.sin(turn[j]) * (s1 - s0) / 2])
                lean /= math.hypot(*lean)
                N[j, i] = d[0] * lean[0], lean[1], d[1] * lean[0]
                U[j, i] = 5 + (k + i / across) * far, way[j]
        mid = many // 2
        over = np.cross(Q[mid + 1, 0] - Q[mid, 0], Q[mid + 1, 1] - Q[mid, 0])[1] > 0
        Q_, N_, U_ = (v[:, ::-1] if over else v for v in (Q, N, U))
        since = len(self.M.P)
        o.sheet(self.M, Q_, N_, BLANK, U_)
        self.M.F[since:] = (-5e4 - U_[..., 1]).ravel().tolist()  # it is told how far round its curve each spot lies (bridges.ts), or its stone would be drawn out along the haunches
        lid = crown + .3 if top is None else top
        for e in ends:
            c = self.q(k + (1 - e) * .9 + e * .1, (s0 + s1) / 2)
            for j in range(many):
                (x0, h0, z0), (x1, h1, z1) = Q[j, across * e], Q[j + 1, across * e]
                self.quad([(x0, h0, z0), (x1, h1, z1), (x1, lid, z1), (x0, lid, z0)], (c[0], crown, c[1]))
        if top is not None:
            p = [self.q(k, s0), self.q(k + 1, s0), self.q(k + 1, s1), self.q(k, s1)]
            self.quad([(v[0], top, v[1]) for v in p], (p[0][0], top - 9, p[0][1]))

    def corridor(self, k: int, s0: float, s1: float, y0: float, y1: float, wide: float, back=None, ends=()) -> None:
        """What runs between two rings of piers: too broad for one vault, it has a row of piers down its middle, of `back`, and a vault to each side. `y1` is the floor over it.
        Without `back` one vault does for it: up there it is only seen from the street."""
        rough, m, t = {BLANK: self.poured, TRIM: self.poured}, (s0 + s1) / 2, .65
        one = back is None or s1 - s0 <= 7
        half = (s1 - s0) / 2 - (0 if one else t)
        rise, crown = min(half * .5, (y1 - y0) * .26), y1 - .55
        self.M.wear = rough
        if one:
            self.vault(k, s0 - .05, s1 + .05, crown, min(half * .85, (y1 - y0) * .26), y1, ends)
            return
        self.vault(k, s0 - .05, m - t + .05, crown, rise, y1, ends)
        self.vault(k, m + t - .05, s1 + .05, crown, rise, y1, ends)
        self.quad([(*(v := self.q(j, e))[:1], y1, v[1]) for j, e in ((k, m - t), (k + 1, m - t), (k + 1, m + t), (k, m + t))], (*self.q(k, m)[:1], y1 - 9, self.q(k, m)[1]))
        self.M.wear = back
        self.arched(k, m - t, m + t, y0, y1 - .1, wide, y0, crown - rise - y0 - .15, 6, ring=None)

    # ---------------------------------------------------------------------------------------- its rings
    def build(self) -> None:
        p, n, M = self.p, self.n, self.M
        S = [float(v) for v in p["storeys"]]
        attic = float(p.get("attic", 0))
        arch = [float(v) for v in p.get("arch", (self.long * .62, S[0] * .67))]
        ruin = float(p.get("ruin", 0))
        r1, r2, r3 = (float(v) for v in p.get("rings", (self.deep * .25, self.deep * .46, self.deep * .69)))
        front = p.get("front")
        up = [k for k in range(n) if self.within(k, front)]
        if front:  # in their order round it, so that both ends are known
            up.sort(key=lambda k: (self.mid(k) - front[0]) % 360)
        ends = p.get("ends", ("cut", "cut")) if front else ("cut", "cut")
        a, b = (2 if e == "steps" else 0 for e in ends)
        rows = [up[min(i, a):len(up) - min(i, b)] for i in range(len(S))]  # where it was propped, each storey goes on a bay further than the one it carries
        high = rows[-1]
        foot = np.r_[0, np.cumsum(S)]
        thick = min(2.7, self.long * .4)
        order = p.get("order", True)
        wild = _noise(7, n, 12)
        self.wild = wild
        calm = np.convolve(np.r_[wild[-4:, 0], wild[:, 0], wild[:4, 0]], np.ones(7) / 7, "same")[4:-4]
        calm = np.argsort(np.argsort(calm)) / n  # ranked, so that a tenth is a tenth
        if ends[0] == "steps":  # the crown runs on but for a gap of three bays
            calm[high], calm[high[10:13]] = 1, 0
        crown, slim = [], bool(front) and ends[0] == "steps"
        self.mended = [{those[q] for q in range(2 - i)} if slim and i < 2 else set() for i, those in enumerate((rows + rows[-1:] * 3)[:3])]
        for k in up:
            for i, h in enumerate(S):
                those = rows[i]
                if k not in those:
                    continue
                first, last = front and k == those[0], front and k == those[-1]
                y0, y1, since = float(foot[i]), float(foot[i + 1]), len(M.P)
                self.wear(self.dark if i == 0 else self.stone)
                again = i < 2 and slim and k in those[:2 - i]  # Valadier's: the last bays were put up again, in brick rubbed smooth
                if again:
                    self.wear(self.ochre)
                sill = .35 if i == 0 else h * .165
                tall = min(arch[1] * (1 if i == 0 else .92), h - sill - h * .22 - .3)
                self.arched(k, 0, thick, y0, y1, arch[0], y0 + sill, tall, 26, back={BLANK: self.stone, TRIM: self.stone}, wedges=0 if again else 13, bite=0 if again else .21 * ruin, impost=.27)
                if front and any(ends[e] == "rake" and those[q] <= k <= those[w] for e, q, w in ((0, 0, 1), (1, -2, -1))):  # the masons who built it walled up the arches next to it
                    self.wear(self.brick)
                    r = arch[0] / 2 + .05
                    line = [(-r, y0 + sill), *((r * math.cos(t), y0 + sill + tall - r + r * math.sin(t)) for t in np.linspace(math.pi, 0, 14)), (r, y0 + sill)]
                    self.quad([self._proud(k, 0, u, y, -.45) for u, y in line], self._proud(k, 0, 0, y0 + tall / 2, -2))
                self.under(since, y1 - h * .205)
                if first or last:
                    self.end(k if first else k + 1, 0, thick, y0, y1, bool(first))
                if i == 1 or i == len(S) - 1 and i > 1:  # the corridors behind it, and the floor over them
                    self.corridor(k, thick, r1 if i <= 2 else min(thick + 5.6, r1), float(foot[i - 1]), y0 + .1, arch[0] * .9, {BLANK: self.stone, TRIM: self.stone} if i == 1 else None,
                                  ends=[e for e, on in ((0, first), (1, last)) if on])
                if i == 0 and p.get("gates") and k not in (0, n // 2):
                    a, b = self.q(k, thick * .7), self.q(k + 1, thick * .7)
                    d = (b - a) / math.hypot(*(b - a))
                    m = (a + b) / 2
                    q0, q1 = m - d * arch[0] / 2, m + d * arch[0] / 2
                    M.wear = {BLANK: (K.METAL, "#3d4043", 0)}
                    M.bar((q0[0], y0 + sill + tall * .33, q0[1]), (q1[0], y0 + sill + tall * .33, q1[1]), .04, tall * .66, K.RAIL, BLANK, size=.17)
            if attic and k in high:
                first, last = front and k == high[0], front and k == high[-1]
                y0 = float(foot[-1])
                self.wear(self.pale)
                lost = calm[k] < ruin * .5  # in long runs, not here and there
                broken = [y0 + attic - ((1.75 + ruin * (.8 * wild[k, 1] + .25 * wild[k, 2 + i])) if lost else 0) for i in range(4)]
                slant = first and ends[0] == "steps" or last and ends[1] == "steps"
                if slant:  # its last bay is half gone: stones of the old wall end in teeth, and brick leans against them
                    self.stump(k + 1 if first else k, -1 if first else 1, y0, attic, thick * .8)
                    continue
                since = len(M.P)
                self.wear((self.stone[0], self.stone[1], self.stone[2] * 1.05))  # it was put together in haste, of old stones of every height
                hole = (1.35, 2.15, y0 + attic * .585) if k % 2 else (.95, 1.15, y0 + attic * .12)
                self.solid(k, 0, thick * .8, y0, broken, hole, back={BLANK: self.core, TRIM: self.core})
                if first or last:
                    self.end(k if first else k + 1, 0, thick * .8, y0, broken[0 if first else -1], bool(first))
                # three corbels to a bay, which held the masts of the awning, and a plinth
                self.wear(self.stone)
                for e in (-.31, 0, .31):
                    u = e * self.long
                    self.block([self._plan(k, 0, u - .3, .62), self._plan(k, 0, u + .3, .62), self._plan(k, 0, u + .3, -.1), self._plan(k, 0, u - .3, -.1)], y0 + attic * .665, y0 + attic * .705)
                self.under(since, y0 + attic * .665)  # (it runs black from under them)
                since = len(M.P)
                self.wear(self.pale)  # a moulding runs over the small windows, from one flat column to the next
                self.block([self._plan(k, 0, u, v) for u, v in ((-.45 * self.long, .20), (.45 * self.long, .20), (.45 * self.long, -.1), (-.45 * self.long, -.1))], y0 + attic * .205, y0 + attic * .228, under=True)
                self.under(since, y0 + attic * .665)
                if not lost:
                    crown.append(k)
        self.wear(self.pale)
        self.runs(crown, lambda k: .98, float(foot[-1]) + attic - 1.9, 1.9)
        for k in crown:  # the brackets under its lip
            self.teeth(k, 6, .36, float(foot[-1]) + attic - .95, float(foot[-1]) + attic - .48, .3, .80)
        if front:
            top = float(foot[-1])
            for e, k, way in ((ends[0], high[0], -1), (ends[1], high[-1] + 1, 1)):
                if e == "steps":  # against the end of every storey leans a spur of brick, which stands on the one below
                    for i, those in enumerate(rows):
                        q = those[0] if way < 0 else those[-1] + 1
                        y0, y1 = float(foot[i]), float(foot[i + 1])
                        self.spur(q, way, [(y0, .55 + .27 * (y1 - y0)), (y1 - 1.2, .85), (y1 - .3, .45)], .2, thick * .8)
                        if i < 2:  # on a foot of white stone
                            self.wear(self.pale)
                            a, b = self.q(q, .08), self.q(q, thick * .9)
                            d = self.q(q + way, .08) - a
                            d = d / math.hypot(*d) * (.75 + .27 * (y1 - y0))
                            self.block([tuple(a), tuple(a + d), tuple(b + d), tuple(b)], y0, y0 + 1.15)
                elif e == "rake":  # a slope of brick from the crown down to the street
                    self.rake(k, way, 0, top + attic * .95, self.long * 1.75, 0, 0, thick * 1.5)
        if order:
            self.orders(rows, S, foot, attic)
        if slim:
            self.terraces(rows, foot, thick, r1)
        self.inside(up, S, foot, r1, r2, r3, thick, ruin, wild, [[(rows[i][0] - q) % n for q in (1, 2)] for i in (0, 1)] if slim and len(S) > 1 else [[], []])
        self.age(ruin, r1)
        self.under(0)

    def rake(self, k: int, way: int, y0: float, y1: float, reach: float, over: float, s0: float, s1: float) -> None:
        """A buttress that leans against the end of the ring at pier k: `reach` long at its foot, nothing at its top, one even slope, laid in lifts of brick of
        which none is quite the colour of the next."""
        self.spur(k, way, [(y0, reach), *([(y0 + over, reach)] if over else []), (y1, 0)], s0, s1)

    def spur(self, k: int, way: int, line, s0: float, s1: float) -> None:
        """Brick built against pier k: `line` is how far out its slope stands at each height, from the foot up. Two alike heights make a step."""
        a, b = self.q(k, s0), self.q(k, s1)
        d = self.q(k + way, s0) - a
        d = d / math.hypot(*d)
        Y, U = (np.array(v, float) for v in zip(*line))
        many = max(int((Y[-1] - Y[0]) / 1.3), 2)
        lot = _noise(19 + int(k) + int(Y[0]), many, 2)
        cut = [Y[0] + (Y[-1] - Y[0]) * (i + .6 * (lot[i, 0] - .5)) / many for i in range(1, many)]
        cut = sorted({*(round(v, 3) for v in cut if min(abs(v - Y)) > .12), *Y.tolist()})
        P = lambda u, w, y: (float((a + d * u + (b - a) * w)[0]), y, float((a + d * u + (b - a) * w)[1]))
        o_, lift = .10 / max(s1 - s0, .1), .16
        for i, (low, high) in enumerate(zip(cut, cut[1:])):
            self.wear((self.brick[0], _tint(self.brick[1], .84 + .32 * lot[i % many, 1]), self.brick[2]))
            j = int(np.searchsorted(Y, (low + high) / 2, "right")) - 1
            out = lambda y: float(U[j] + (U[j + 1] - U[j]) * (y - Y[j]) / (Y[j + 1] - Y[j]))
            u, v = out(low), out(high)
            for w in (0, 1):
                self.quad([P(0, w, low), P(u, w, low), P(v, w, high), P(0, w, high)], P(u / 2, 1 - w, (low + high) / 2))
            self.quad([P(u, 0, low), P(u, 1, low), P(v, 1, high), P(v, 0, high)], P(u - 1, .5, low - 1))
        # its slope is brick to the edge; only where it steps back a course of slabs sheds the rain
        self.wear(self.pale)
        for (y0, u0), (y1, u1) in zip(line, [*line[1:], (line[-1][0], 0.0)]):
            if u0 - u1 < .05 or y1 - y0 > .3 * (u0 - u1):
                continue
            p = [(u0, w, y0) for w in (-o_, 1 + o_)] + [(u1, w, y1) for w in (1 + o_, -o_)]
            up_ = [(P(u, w, y)[0], y + lift, P(u, w, y)[2]) for u, w, y in p]
            dn = [(P(u, w, y)[0], y - .12, P(u, w, y)[2]) for u, w, y in p]
            self.quad(up_, tuple(np.mean(dn, 0) - (0, 1, 0)))
            for i in range(4):
                self.quad([dn[i], dn[(i + 1) % 4], up_[(i + 1) % 4], up_[i]], tuple(np.mean(dn, 0)))

    def stump(self, k: int, way: int, y0: float, attic: float, thick: float) -> None:
        """Where the attic breaks off, past pier k: the old wall's courses end one further out than the next, a narrow slope of brick holds them, with a shoulder near its top,
        and at its foot a parapet of brick runs on to the end of the storey below."""
        lot, a = np.random.default_rng(31), self.q(k, 0)
        d, e = self.q(k + way, 0) - a, self.q(k, 1) - a
        d, e = d / math.hypot(*d), e / math.hypot(*e)
        y, last = y0 + .02, 0.0
        while y < y0 + attic - .5:
            h = min(lot.uniform(.75, 1.25), y0 + attic - y)
            u = lot.uniform(.35, 1.75) * (1 if y < y0 + attic - 3 else 1.15)
            u = u if abs(u - last) > .22 else u + .5
            self.wear(self.pale if lot.random() < .5 else self.stone)
            self.block([tuple(a), tuple(a + d * u), tuple(a + d * u + e * thick), tuple(a + e * thick)], y, y + h, under=True)
            y, last = y + h, u
        low = attic * .16
        self.spur(k, way, [(y0, self.long * .98), (y0 + low, self.long * .98), (y0 + low, 1.7 + .30 * (attic * .82 - low)), (y0 + attic * .82, 1.7), (y0 + attic * .91, 1.25), (y0 + attic * .95, .6)], .16, thick)

    def terraces(self, rows, foot, thick: float, r1: float) -> None:
        """Where a propped storey runs on past the one it carries: a floor, and a parapet of brick with a rail on it. Behind it the corridor's open end is seen, a vault in a wall."""
        for i, those in enumerate(rows[:-1]):
            k, y0, y1 = those[0], float(foot[i]), float(foot[i + 1])
            self.wear(self.rough)
            self.floor(k, .3, r1, y1 + .08, .9)
            self.wear(self.ochre)
            high = 1.25 if i == 0 else .75
            u = self.long / 2
            self.block([self._plan(k, .05, -u, 0), self._plan(k, .05, u, 0), self._plan(k, .6, u, 0), self._plan(k, .6, -u, 0)], y1 + .05, y1 + high)
            a, b, c = self.q(k, .3), self.q(k + 1, .3), self.q(k, r1)
            self.block([tuple(a), tuple(self.q(k + .08, .3)), tuple(self.q(k + .08, r1)), tuple(c)], y1 + .05, y1 + high)
            for p, q in ((a, b), (a, c)):
                self.rail(p, q, y1 + high)
            # the corridor's end: a wall across it with its vault open
            self.wear(self.ochre)
            s0, s1 = thick - .1, r1 + .1
            m, r, spring = s0 + 2.9, 2.2, y1 - 3.3
            P = lambda s, y: (float(self.q(k, s)[0]), y, float(self.q(k, s)[1]))
            away = lambda s, y, e: (float(self.q(k + e, s)[0]), y, float(self.q(k + e, s)[1]))
            for e in (-1, 1):
                self.quad([P(s0, y0), P(m - r, y0), P(m - r, y1), P(s0, y1)], away(m - r - .1, y0, e))
                self.quad([P(m + r, y0), P(s1, y0), P(s1, y1), P(m + r, y1)], away(s1, y0, e))
                arc = [(m + r * math.cos(t), spring + r * math.sin(t)) for t in np.linspace(math.pi, 0, 11)]
                for (u0, v0), (u1, v1) in zip(arc, arc[1:]):
                    self.quad([P(u0, v0), P(u1, v1), P(u1, y1), P(u0, y1)], away(m, y1 - .2, e))

    def tablet(self, k: int, s: float, y: float, wide: float, tall: float) -> None:
        """White marble with a round top: a cross, and the one line of its writing that can be read from the street."""
        r, at = wide * .21, lambda u, v, w: self._proud(k, s, u, y + v, w)
        line = [(-wide / 2, 0), (wide / 2, 0), (wide / 2, tall), *((r * math.cos(t), tall + .1 + r * math.sin(t)) for t in np.linspace(0, math.pi, 13)), (-wide / 2, tall)]
        for w, small, look in ((.16, 1.0, "#cfcabc"), (.19, .95, "#e3dfd3")):  # a frame, and the field in it
            self.M.wear = {BLANK: (K.MARBLE, look, 2.4)}
            p = [(u * small, tall * .5 + (v - tall * .5) * small) for u, v in line]
            for a, b, c in ((p[0], p[1], p[2]), (p[0], p[2], p[-1])):
                self.quad([at(*q, w) for q in (a, b, c)], at(0, tall / 2, -1))
            self.quad([at(*q, w) for q in p[3:-1]], at(0, tall / 2, -1))
            self.quad([at(*q, w) for q in (p[3], p[-2], (p[-2][0], tall * .9), (p[3][0], tall * .9))], at(0, tall / 2, -1))
            for a, b in zip(p, p[1:] + p[:1]):
                self.quad([at(*a, w), at(*b, w), at(*b, -.1), at(*a, -.1)], at(0, tall / 2, w / 2))
        self.M.wear = {BLANK: (K.PLASTER, "#5b5248", 0)}

        def stroke(a, b, t):
            n = np.array([a[1] - b[1], b[0] - a[0]]) / math.hypot(b[0] - a[0], b[1] - a[1]) * t / 2
            self.quad([at(*(np.array(q) + e * n), .196) for q, e in ((a, -1), (b, -1), (b, 1), (a, 1))], at(0, tall / 2, -1))
        _, _, _, d, out = self._frame(k, s)
        way = 1 if out[0] * d[1] - out[1] * d[0] < 0 else -1  # which way it is read
        stroke((0, tall * .86), (0, tall + .1 + r * .78), .10)
        stroke((-r * .42, tall + .1 + r * .34), (r * .42, tall + .1 + r * .34), .10)
        high, pitch = tall * .15, wide * .86 / 16
        for i, c in enumerate("PIVS IX PONT MAX"):
            for a, b in zip(LETTERS.get(c, ""), LETTERS.get(c, "")[1:]):
                if a != " " and b != " ":
                    p, q = ((way * ((i - 7.5) * pitch + (int(v) % 3 - 1) * pitch * .33), tall * .34 + (2 - int(v) // 3) * high / 2) for v in (a, b))
                    stroke(p, q, .034)

    def rail(self, p, q, y: float) -> None:
        """Two thin rods on posts, as whoever looks after a ruin puts along its edges."""
        self.M.wear = {BLANK: (K.METAL, "#5d5c58", 0)}
        for h in (.5, .95):
            self.M.bar((p[0], y + h, p[1]), (q[0], y + h, q[1]), .045, .045, K.ROD, BLANK)
        many = max(round(math.hypot(*(q - p)) / 1.8), 1)
        for i in range(many + 1):
            x, z = p + (q - p) * i / many
            self.M.bar((x, y - .05, z), (x, y + .97, z), .05, .05, K.BOX, BLANK)

    def again(self, k: int, upper: bool, r1: float, t1: float, y0: float, y1: float, aw: float, back) -> None:
        """A bay of the wall that joins the outer ring's end to the bare inner ring, put up in brick two centuries ago: an arch with a moulding, and flat columns with white capitals."""
        self.wear(self.ochre)
        self.arched(k, r1 - .1, r1 + t1, y0, y1, aw * 1.06, y0 + (.9 if upper else .2), (y1 - y0) * (.64 if upper else .68), 18, ring=(.5, .09), back=back, impost=.2)
        for q in (k, k + 1):
            c, inn = self.q(q, r1 - .1), self.q(q, r1 + .9) - self.q(q, r1 - .1)
            inn = inn / math.hypot(*inn)
            t, e = np.array([-inn[1], inn[0]]), y1 - ((y1 - y0) * .17 if upper else 2.65)
            for look, w, d, a, b in ((self.pale, .66, .42, y0 + .02, y0 + .7), (self.ochre, .55, .30, y0 + .7, e - .95), (self.pale, .57, .33, e - .95, e - .4), (self.pale, .74, .48, e - .4, e)):
                self.wear(look)
                self.block([tuple(c - t * w - inn * d), tuple(c + t * w - inn * d), tuple(c + t * w + inn * .2), tuple(c - t * w + inn * .2)], a, b, under=w > .6)
        self.wear(self.ochre)
        if upper:
            self.run(k, 1, y1 - (y1 - y0) * .17, (y1 - y0) * .17, .62, r1 - .1)
        else:  # over the lower arches runs a thin cornice, and a plain wall stands on it up to the next arches' sills
            self.run(k, 1, y1 - 2.65, .5, .34, r1 - .1)
            self.run(k, 1, y1 - .28, .3, .30, r1 - .1)

    def under(self, since: int, ledge: float | None = None) -> None:
        """Tells the page how far below the ledge that sheds the rain on it each corner lies, for all since then; without one, all that has not been told that there
        is none. (It goes where a pier in a river has the water's height: see `foot` in bridges.ts.)"""
        F = self.M.F
        for i in range(since, len(F)):
            if ledge is not None:
                F[i] = -2e4 - max(min(ledge - self.M.P[i][1], 60), -9)
            elif F[i] > -1.5e4:
                F[i] = -2e4 - 60

    def teeth(self, k: int, many: int, wide: float, y0: float, y1: float, back: float, out: float) -> None:
        """Small blocks in a row under a cornice, `many` to a bay."""
        for i in range(many):
            u = ((i + .5) / many - .5) * self.long
            f = [self._plan(k, 0, u + e * wide / 2, w) for e, w in ((-1, back), (-1, out), (1, out), (1, back))]
            c = np.mean(f, 0)
            for (x0, z0), (x1, z1) in zip(f, f[1:]):
                self.quad([(x0, y0, z0), (x1, y0, z1), (x1, y1, z1), (x0, y1, z0)], (c[0], (y0 + y1) / 2, c[1]))
            self.quad([(x, y0, z) for x, z in f], (c[0], y1, c[1]))

    def runs(self, those, out, y: float, h: float, ruin: float = 0) -> None:
        """An entablature over all these bays, in one piece as far as it juts out alike: `out` of each bay. In a ruin lumps have fallen from it."""
        if ruin:
            rng = np.random.default_rng(int(y * 10))
            pieces, last = [], None
            for k in those:
                lot = rng.random(3)
                cuts = [(0, 1, out(k))]
                if lot[0] < .38 * ruin and out(k) > .8:
                    u, w = .1 + .55 * lot[1], .07 + .17 * lot[2]
                    cuts = [(0, u, out(k)), (u, u + w, -out(k)), (u + w, 1, out(k))]  # (less than nothing: without its lip)
                for a, b, q in cuts:
                    if last and last[2] == q and abs(last[1] - (k + a)) < 1e-6:
                        last[1] = k + b
                    else:
                        last = [k + a, k + b, q]
                        pieces.append(last)
            for a, b, q in pieces:
                self.run(a, b - a, y, h, q)
            return
        i = 0
        while i < len(those):
            j = i + 1
            while j < len(those) and those[j] == (those[j - 1] + 1) % self.n and out(those[j]) == out(those[i]):
                j += 1
            self.run(those[i], j - i, y, h, out(those[i]))
            i = j

    def run(self, k: float, many: float, y: float, h: float, out: float, s: float = 0.0, dentils: bool = False) -> None:
        """An entablature along bays k to k + many: what it carries juts out furthest."""
        path = [tuple(self.q(v, s)) for v in (k, *range(math.floor(k) + 1, math.ceil(k + many - 1e-9)), k + many)]
        a, b = np.array(path[0]), np.array(path[-1])
        d = b - a
        inward = self.q(k, s + 1) - self.q(k, s)
        if (np.array([-d[1], d[0]]) @ inward) > 0:
            path = path[::-1]
        f = lambda *q: [(x * abs(out), y + v * h) for x, v in q]
        lip = ((.92, .80), (.95, .90), (1.0, 1.0)) if out > 0 else ((.66, .80), (.74, .88), (.60, .99))
        o.moulding(self.M, path, f((.26, 0), (.26, .16), (.34, .16), (.34, .34), (.44, .37), (.44, .42), (.30, .43), (.30, .66), (.50, .70), (.58, .77), *lip, (0, 1.03)), kind=BLANK)

    def orders(self, rows, S, foot, attic: float) -> None:
        """Half columns on the piers, each storey's own; what they carry; flat ones on the attic."""
        M, n = self.M, self.n
        both, high = [sorted({k for q in those for k in (q, (q + 1) % n)}) for those in rows], rows[-1]
        r = self.long * .073
        wild = _noise(11, n, 8)
        for i, h in enumerate(S):
            y0, y1 = float(foot[i]), float(foot[i + 1])
            e = h * .205
            base = y0 + (.35 if i == 0 else h * .165)
            since = len(M.P)
            for k in both[i]:
                c, inn = self.q(k, .05), self.q(k, 1) - self.q(k, 0)
                inn = inn / math.hypot(*inn)
                self.wear(self.ochre if k in self.mended[min(i, 2)] else self.stone if wild[k, i] > .35 else self.pale)  # (a mended bay is of one stuff, its column too)
                g = math.atan2(-inn[1], -inn[0]) - math.pi / 2
                if i:  # each stands on a pier of the parapet
                    t = np.array([-inn[1], inn[0]])
                    w, d = r * 1.42, r * 1.45
                    self.block([tuple(c - t * w - inn * d), tuple(c + t * w - inn * d), tuple(c + t * w + inn * .3), tuple(c - t * w + inn * .3)], y0, base)
                o.column(M, tuple(c), base, y1 - e, r, ORDERS[min(i, 2)], d=(-inn[1], inn[0]), sides=16 if i else 28, start=g, sweep=math.pi, fine=False)
                if not i and r > .3:  # whoever walks up to it stands beside its foot: a round of stone on a square one, worn by hands
                    o.lathe(M, tuple(c), [(r * u, base + r * v) for u, v in ((1.28, .30), (1.36, .40), (1.38, .52), (1.34, .64), (1.22, .73), (1.13, .80), (1.06, .98), (1.0, 1.25))], 14, TRIM, g, math.pi, .9)
                if i:
                    self.capital(c, inn, y1 - e, r, i == 1)
            self.under(since, y1 - e)
            since = len(M.P)
            new = [k for k in rows[i] if k in self.mended[min(i, 2)]]
            self.wear(self.ochre)
            self.runs(new, lambda k: .95, y1 - e, e)
            self.wear(self.stone)
            self.runs([k for k in rows[i] if k not in new], lambda k: .95, y1 - e, e, float(self.p.get("ruin", 0)))
            if i == len(S) - 1 and i > 1:
                for k in rows[i]:
                    self.teeth(k, 11, .30, y1 - e * .47, y1 - e * .31, .28, .46)
            self.under(since, y1)
        if attic:
            y0, since = float(foot[-1]), len(M.P)
            for k in high[1:] if len(high) < n else both[-1]:
                c, inn = self.q(k, 0), self.q(k, 1) - self.q(k, 0)
                inn = inn / math.hypot(*inn)
                t = np.array([-inn[1], inn[0]])
                self.wear(self.pale)
                for w, d, a, b in ((.74, .56, 0, .30), (.62, .46, .30, 1.35), (.70, .54, 1.35, 1.60), (.46, .30, 1.60, attic - 3.0), (.52, .37, attic - 3.0, attic - 2.88), (.52, .40, attic - 2.88, attic - 2.5), (.61, .50, attic - 2.5, attic - 2.12), (.72, .60, attic - 2.12, attic - 1.9)):  # a foot, a shaft, and a capital that opens in two rows of leaves
                    self.block([tuple(c - t * w - inn * d), tuple(c + t * w - inn * d), tuple(c + t * w + inn * .2), tuple(c - t * w + inn * .2)], y0 + a, y0 + b, under=w > .5)
            self.under(since, y0 + attic - 1.9)

    def capital(self, c, inn, top: float, r: float, ionic: bool) -> None:
        """What tells one storey's order from the next at a glance: two scrolls, or two rows of plain leaves, as the masons left them here."""
        M, t = self.M, np.array([-inn[1], inn[0]])
        at = lambda u, out, y: tuple(np.insert(c + t * u - inn * out, 1, y))
        if ionic:
            R, many = r * .56, 12
            for s in (-1, 1):
                mid = (s * r * 1.05, top - r * .66)
                ring = lambda q, out: [at(mid[0] + q * math.cos(a), out, mid[1] + q * math.sin(a)) for a in np.arange(many) * o.TAU / many]
                inside = at(mid[0], r * .5, mid[1])
                rounds = [ring(R, 0), ring(R, r * 1.20), ring(R * .78, r * 1.20), ring(R * .70, r * 1.10), ring(R * .42, r * 1.10), ring(R * .34, r * 1.24)]  # its rim, the hollow that winds in, its eye
                for a, b in zip(rounds, rounds[1:]):
                    for k in range(many):
                        o.pane(M, [a[k - 1], a[k], b[k], b[k - 1]], BLANK, inside if a is rounds[0] else at(mid[0], 0, mid[1]))
                o.pane(M, rounds[-1], BLANK, inside)
            return
        for low, high, wide, many in ((1.95, 1.05, .62, (-60, 0, 60)), (1.35, .30, .66, (-32, 32))):
            for a in np.radians(many):
                n, u = np.array([math.sin(a), math.cos(a)]), np.array([math.cos(a), -math.sin(a)])
                q = lambda side, out, y: at(n[0] * out * r + u[0] * side * r, n[1] * out * r + u[1] * side * r, top - y * r)
                w = wide / 2
                o.pane(M, [q(-w, .95, low), q(w, .95, low), q(w * .8, 1.16, high + .12), q(-w * .8, 1.16, high + .12)], BLANK, q(0, 0, low))
                o.pane(M, [q(-w * .8, 1.16, high + .12), q(w * .8, 1.16, high + .12), q(w * .55, 1.42, high), q(-w * .55, 1.42, high)], BLANK, q(0, 0, 2.6))
                o.pane(M, [q(-w * .55, 1.42, high), q(w * .55, 1.42, high), q(w * .5, 1.05, high - .06), q(-w * .5, 1.05, high - .06)], BLANK, q(0, 1.2, 3))

    def age(self, ruin: float, r1: float) -> None:
        """What two thousand years did to its colours, laid on corner by corner: soot where rain never comes, stone that was put back paler, brick patched with
        every other brick. Broad patches only: the page draws the stones."""
        M, C = self.M, np.array([_rgb(c) for c in self.M.C]) / 255
        P, N, S = np.array(M.P, float), np.array(M.N, float), np.array(M.S)
        if not ruin or not len(P):
            return
        rng = np.random.default_rng(9)
        x, y, z = P.T

        def cloud(size: float, k: int) -> np.ndarray:  # a smooth field over space, about 0
            v = np.zeros(len(P))
            for _ in range(5):
                a = rng.normal(size=3) * (1, .8, 1)
                v += np.sin((P @ (a / np.linalg.norm(a))) * o.TAU / (size * rng.uniform(.7, 1.6)) + rng.uniform(0, o.TAU))
            return v / 2.2
        broad, small, tone = cloud(34, 0), cloud(9, 1), cloud(17, 2)
        stone, brick = S == self.stone[0], S == K.BRICK
        k = 1 + ruin * np.where(stone, .20 * broad + .10 * small, .12 * broad + .11 * small)
        k *= 1 - ruin * .34 * np.clip(-N[:, 1], 0, 1) * stone  # under every cornice and arch
        first = float(self.p["storeys"][0]) * 1.9
        k *= 1 - ruin * .16 * stone * np.clip(1 - y / first, 0, 1) * np.clip(.6 + broad, 0, 1.4)  # the street's own soot
        a, b = self.a, self.b
        back = (1 - np.hypot((x - self.at[0]) / a, (z - self.at[1]) / b)) * (a + b) / 2  # about how far in from the outer face
        if len(self.p["storeys"]) > 2:  # under the vaults behind the outer wall no day has come for so long that all is black
            roof = float(sum(self.p["storeys"][:2]))
            hid = np.array([self.within(0, None) if not self.p.get("front") else (g - self.p["front"][0]) % 360 <= self.p["front"][1] for g in np.degrees(np.arctan2(z - self.at[1], x - self.at[0]))])
            k *= 1 - .70 * hid * (back > 3.2) * (back < float(self.p.get("rings", (13,))[0]) + 1.2) * (y < roof + .05) * (y > float(self.p["storeys"][0]) * .3)
        C *= k[:, None]
        grey, tan = np.array([.56, .53, .48]), _rgb(self.stone[1]) / 255
        m = np.clip(tone * .9 - .1, 0, .75)[:, None] * (brick * ruin)[:, None]
        C = C * (1 - m) + (np.where((small > 0)[:, None], tan * .92, grey)) * m
        C = np.round(np.clip(C, 0, 1) * 85) * 3  # (few enough shades to look each up once)
        M.C = ["#%02x%02x%02x" % tuple(int(v) for v in c) for c in C]

    def inside(self, up, S, foot, r1, r2, r3, thick, ruin, wild, joined=((), ())) -> None:
        p, n, M = self.p, self.n, self.M
        y1 = float(foot[1])
        y2 = float(foot[min(2, len(S))])
        inner = float(p.get("inner", y2 * 1.28 if len(S) > 2 else y2))
        t1 = min(1.9, self.long * .28)
        podium = 3.2 if self.c > 30 else 2.2
        seats = float(p.get("seats", 0 if ruin > .5 else 1))
        vaults = p.get("vaults")
        soft = np.convolve(np.r_[wild[-3:, 7], wild[:, 7], wild[:3, 7]], np.ones(5) / 5, "same")[3:-3]
        gate = {0, n // 2} | ({n // 4, n // 4 * 3} if n % 4 == 0 else set())
        up2 = y1 + (y2 - y1) * .62  # how high the seats lean against the second ring
        low = y1 * .60
        whole, rise0 = seats > 0 and len(up) == n, float(foot[min(2, len(S))]) - .6
        for k in range(n):
            stone = {BLANK: self.stone, TRIM: self.stone}
            brick = {BLANK: self.core, TRIM: self.core}
            aw = self.long * .60 * (1 - r1 / self.deep * .45)
            # the second ring, two storeys of arches and a wall of brick over them
            M.wear = stone
            torn = ruin > .5 and seats == 0  # its marble is gone and what the arches stood in is laid bare
            if k in joined[0]:
                self.again(k, False, r1, t1, 0, y1, aw, brick)
                M.wear = stone
            else:
                self.arched(k, r1, r1 + t1, 0, y1, aw, .2, y1 * .66, 18 if torn and k not in up else 9, ring=(.62, .05) if torn else (.4, .07), back=brick, wedges=9 if torn else 0, bite=.24 * ruin if torn else 0, impost=.16 if torn else 0)
            if seats > 0 and k not in gate:  # what carries the seats is solid behind the first two rings: nobody looks through it to the sand
                p0, p1, away = self.q(k, r2), self.q(k + 1, r2), self.q(k, r2 + 5)
                s_, top_ = (thick, rise0) if whole else (r1 + t1, podium + (inner - 1.1 - podium) * seats)
                h_ = top_ + (podium - top_) * (r2 - s_) / (self.deep - .8 - s_) - .45  # up to the seats' underside
                M.wear = brick
                self.quad([(p0[0], -.2, p0[1]), (p1[0], -.2, p1[1]), (p1[0], h_, p1[1]), (p0[0], h_, p0[1])], (away[0], y1, away[1]))
            if whole:  # the seats run on over it to the outer wall, and what is seen through the upper arches is the wall under them
                at = lambda s_: rise0 + (podium - rise0) * (s_ - thick) / (self.deep - .8 - thick)
                p0, p1 = (self.q(j, r1) for j in (k, k + 1))
                self.quad([(p0[0], y1, p0[1]), (p1[0], y1, p1[1]), (p1[0], at(r1), p1[1]), (p0[0], at(r1), p0[1])], (*(self.q(k, r1 + 5)[:1]), y1, self.q(k, r1 + 5)[1]))
                v = [self.q(k, thick - .1), self.q(k + 1, thick - .1), self.q(k + 1, r1), self.q(k, r1)]
                self.quad([(v[0][0], rise0 - .5, v[0][1]), (v[1][0], rise0 - .5, v[1][1]), (v[2][0], at(r1) - .5, v[2][1]), (v[3][0], at(r1) - .5, v[3][1])], (v[0][0], rise0 + 40, v[0][1]))
                self.string(k, r1, y1 - .75)
                M.wear = stone
                self.rows(k, thick - .05, self.deep - .8, rise0, podium, int((self.deep - thick) / .76))
                continue
            if k in joined[1]:
                self.again(k, True, r1, t1, y1, y2, aw, brick)
                M.wear = stone
            elif torn and k not in up:
                self.bare(k, r1, r1 + t1, y1, y2, aw, wild[k, 1] < .88, brick)
            else:
                if ruin > .5 and k in up and wild[k, 4] < .72:  # behind most of the outer wall's arches these are walled up: dark, and no sky
                    M.wear = brick
                    self.solid(k, r1 + .05, r1 + t1, y1, [y2], back=brick)
                    M.wear = stone
                else:
                    self.arched(k, r1, r1 + t1, y1, y2, aw, y1 + .9, (y2 - y1) * .60, 9, ring=(.4, .07) if k % 3 else None, back=brick)
                for y in (y1, y2):
                    self.string(k, r1, y - .75)
            if inner > y2 + .5 and k in joined[1]:  # a plain wall, lower than the old one, with a parapet and a rail
                self.wear(self.ochre)
                top_ = y2 + (inner - y2) * .62
                self.solid(k, r1 - .05, r1 + t1 - .3, y2, [top_])
                self.end(k, r1 - .05, r1 + t1 - .3, y2, top_, True)
                self.wear(self.pale)
                self.block([self._plan(k, r1, u, v) for u, v in ((-.5 * self.long, .22), (.5 * self.long, .22), (.5 * self.long, -.6), (-.5 * self.long, -.6))], top_, top_ + .22, under=True)
                self.rail(self.q(k, r1 + .3), self.q(k + 1, r1 + .3), top_ + .2)
            elif inner > y2 + .5:
                tops = [inner - ruin * 1.6 * wild[k, 2 + i] * (wild[k, 5] > .45) - (ruin * 1.0 if soft[k] < .40 else 0) for i in range(4)]
                bald = torn and k not in up  # seen from the street: its top was made level when it was mended, and rows of beams have left their holes
                if bald:
                    tops = [inner - .25 - .30 * round(2 * soft[k])] * 2
                M.wear = brick
                self.solid(k, r1 + .08, r1 + t1 - .3, y2, tops, ((1.45, 2.6, y2 + (inner - y2) * .58) if k % 2 else (1.9, 2.3, y2 + 1.75) if wild[k, 1] > .80 else None) if bald else (1.5, 1.9, y2 + (inner - y2) * .52) if k % 2 else (1.1, 1.3, y2 + (inner - y2) * .45) if wild[k, 1] > .5 else None)
                if bald:
                    kept, M.wear = M.wear, {BLANK: (K.BRICK, _mix(self.core[1], "#17110c", .82), .075)}
                    L_ = math.hypot(*(self.q(k + 1, r1) - self.q(k, r1)))
                    lot = np.random.default_rng(700 + k)
                    for h_ in (.12, .42, .80):  # the holes of its beams, in rows, but no two of a size, and many stopped up
                        for u in (-.4, -.2, 0, .2, .4):
                            if lot.random() < .52:
                                u_, v_, z_ = (u + lot.uniform(-.06, .06)) * L_, y2 + (inner - y2) * (h_ + lot.uniform(-.03, .03)), lot.choice([.05, .07, .10, .15])
                                if k % 2 and abs(u_) < 1.1 and v_ > y2 + 2.5:
                                    continue
                                self.quad([self._proud(k, r1 + .08, u_ + a_ * z_, v_ + b_ * z_, .012) for a_, b_ in ((-1, -1), (1, -1), (1, 1), (-1, 1))], self._proud(k, r1, u_, v_, -2))
                    if k % 3 == 1:  # a chase that a stair or a pipe ran in
                        a_, b_ = y2 - .3, y2 + (inner - y2) * lot.uniform(.55, .8)
                        self.quad([self._proud(k, r1 + .08, -.5 * L_ + e_ * .17, v_, .012) for e_, v_ in ((-1, a_), (1, a_), (1, b_), (-1, b_))], self._proud(k, r1, -.5 * L_, y2, -2))
                    M.wear = kept
                    kept = M.wear  # over every bay an arch of long bricks on end takes the wall's weight off what is under it
                    for i in range(15):
                        t0, t1 = (math.pi * (q + .5 * e_ * .86 + .5) / 15 for q, e_ in ((i, -1), (i, 1)))
                        M.wear = {BLANK: (K.BRICK, _tint(self.core[1], lot.uniform(.84, 1.14)), .075)}
                        self.quad([self._proud(k, r1 + .08, (2.35 + w_) * math.cos(t_), y2 + (inner - y2) * .52 + (1.95 + w_) * math.sin(t_), .035) for w_, t_ in ((0, t0), (.72, t0), (.72, t1), (0, t1))], self._proud(k, r1, 0, y2 + 3, -2))
                    M.wear = kept
                elif torn and wild[k, 6] < .8:  # an arch of brick on end in the wall, to take its weight off what is under it
                    kept, M.wear = M.wear, {BLANK: (K.BRICK, _tint(self.core[1], .84), .075)}
                    R, h_ = self.long * (.30 + .06 * wild[k, 7]), y2 + (inner - y2) * .36
                    fan = [self._proud(k, r1 + .08, q * math.cos(t), h_ + q * .62 * math.sin(t), .05) for t in np.linspace(math.pi, 0, 9) for q in (R, R + .62)]
                    for i in range(0, 16, 2):
                        self.quad([fan[i], fan[i + 2], fan[i + 3], fan[i + 1]], self._proud(k, r1, 0, h_, -2))
                    M.wear = kept
            # what carries the upper seats
            has = any(self.within(k, v) for v in vaults) if vaults is not None else soft[k] > ruin * .55
            if seats > 0:  # one slope, from the wall down to the sand
                high_, foot_ = podium + (inner - 1.1 - podium) * seats, r1 + t1
                self.rows(k, foot_, self.deep - .8, high_, podium, int((self.deep - foot_) / .76))
                M.wear = brick
                p0, p1, p2, p3 = self.q(k, foot_), self.q(k + 1, foot_), self.q(k + 1, foot_ + 3.2), self.q(k, foot_ + 3.2)
                y_ = high_ + (podium - high_) * 3.2 / (self.deep - .8 - foot_) - .5
                self.quad([(p0[0], high_ - .5, p0[1]), (p1[0], high_ - .5, p1[1]), (p2[0], y_, p2[1]), (p3[0], y_, p3[1])], (p0[0], high_ + 40, p0[1]))
                self.quad([(p3[0], y1, p3[1]), (p2[0], y1, p2[1]), (p2[0], y_, p2[1]), (p3[0], y_, p3[1])], (*self.q(k, foot_ + 9)[:1], y1, self.q(k, foot_ + 9)[1]))
            else:
                h1, h2 = up2 + .8, y1 + 1.4
                M.wear = {BLANK: self.rough, TRIM: self.rough}
                if has:
                    self.slope(k, r1 + t1, r2 + .3, h1 + 1.5, h2 + .4, .9, .55)
                self.corridor(k, r1 + t1, r2 + 3.5, 0, y1 - .5, aw * .84, brick)  # the walk between the upper and the lower seats, on vaults
                M.wear = brick
                self.arched(k, r2 - .9, r2, y1 - .5, h2, aw * .86, y1 - .45, (h2 - y1) * .5 + 1.55 if h2 - y1 > 3 else max(h2 - y1 - .2, .9), 6, ring=None) if has and h2 - y1 > 2.6 else None
                self.arched(k, r2 + 3.5, r2 + 4.4, 0, y1 + .5, aw * .72, 0, y1 * .52, 6, ring=None)
                # the lower ones, and their front towards the sand
                if (soft[(k + n // 3) % n] > ruin * .62) if vaults is None else has:
                    M.wear = {BLANK: self.rough, TRIM: self.rough}
                    self.slope(k, r2 + 4.4, r3 + .3, low + 1.6, low * .62 + .5, .9, .7)
                    M.wear = brick
                    self.arched(k, r3 - .9, r3, 0, low * .62 + .3, aw * .62, 0, low * .44, 7, ring=None)
                # its walls that run in, each worn down its own way
                for a, b, ya, yb, w in ((r1 + t1, r2, h1 + 1.2, h2 + .1, .95), (r2 + 4.4, r3, low + 1.2, low * .55, .95)):
                    self.fin(k, a, b, ya, yb, w, y1 - .5 if a < r2 else 0, wild[k, 3:9] * ruin)
                if wild[k, 9] < .72 and k not in gate:  # stumps of the innermost
                    self.fin(k, r3 + 2.2, r3 + 2.2 + 3.4 * wild[k, 10] + 1.2, 1.4 + 1.5 * wild[k, 11], 1.2 + 1.2 * wild[k, 8], 1.9, 0, wild[k, 3:9] * .8)
        for those, y_, h_ in zip(joined, (0.0, y1), (y1, y2 - y1)):
            if those:  # against its far end leans one more spur on each storey, on a foot of white stone; a marble tablet between them says who had it built
                self.spur(those[1], -1, [(y_, .45 + .27 * h_), (y_ + h_ - 1.2, .75), (y_ + h_ - .2, .4)], r1 - .15, r1 + t1)
                self.wear(self.pale)
                a_, b_ = self.q(those[1], r1 - .3), self.q(those[1], r1 + t1)
                d_ = self.q(those[1] - 1, r1 - .3) - a_
                d_ = d_ / math.hypot(*d_) * (.62 + .27 * h_)
                self.block([tuple(a_), tuple(a_ + d_), tuple(b_ + d_), tuple(b_)], y_, y_ + 1.05)
        if joined[1]:
            k = joined[0][0]
            self.tablet(k, r1 - .1, y1 - 2.1, 3.7, 2.25)
        # the pavement it all stands on, two steps up from the street and carried down as far as the street may fall away
        self.wear(self.stone)
        for k in range(n):
            edge = -1.5 if k in up else r1 - 1.5
            self.solid(k, edge, self.deep - .7, -4.5, [.0])
            self.solid(k, edge - .5, edge + .1, -4.5, [-.22])
        # the wall round the sand, and what lies under it
        cellars = float(p.get("cellars", 0))
        M.wear = {BLANK: self.stone, TRIM: self.stone}
        wall = podium if seats > 0 else 1.1
        for k in range(n):
            if k in gate and seats > 0:
                continue
            self.solid(k, self.deep - .8, self.deep, -cellars - .3 if cellars else -.3, [wall])
        if cellars:
            self.cellars(cellars)

    def bare(self, k: int, s0: float, s1: float, y0: float, y1: float, wide: float, open_: bool, back) -> None:
        """A storey of an inner ring that has lost its facing: piers of big torn blocks, deep open arches between them, and here and there one that was walled up."""
        lot, M = np.random.default_rng(400 + k), self.M
        old = (self.stone[0], _mix(_tint(self.stone[1], .93), self.core[1], .22), self.stone[2])
        M.wear = {BLANK: old, TRIM: old}
        if open_:
            self.arched(k, s0, s1, y0, y1, wide * .92, y0 + .5, (y1 - y0) * .70, 10, ring=None, back=back)
            M.wear = {BLANK: (K.BRICK, _tint(self.core[1], .9), .075)}  # its head is turned in brick
            r, h = wide * .46, y0 + .5 + (y1 - y0) * .70 - wide * .46
            fan = [self._proud(k, s0, q * math.cos(t), h + q * math.sin(t), .06) for t in np.linspace(math.pi, 0, 10) for q in (r, r + .6)]
            for i in range(0, 18, 2):
                self.quad([fan[i], fan[i + 2], fan[i + 3], fan[i + 1]], self._proud(k, s0, 0, h, -2))
        else:
            self.solid(k, s0 + .05, s1, y0, [y1 + .05], back=back)
        # the pier on this bay's first line
        c, inn = self.q(k, s0), self.q(k, s0 + 1) - self.q(k, s0)
        inn = inn / math.hypot(*inn)
        t, half, y, many = np.array([-inn[1], inn[0]]), (self.long * (1 - s0 / self.deep * .45) - wide) * .42, y0 - lot.uniform(.1, 1.1), 7
        for i in range(many):
            h = max(y1 + (lot.uniform(.5, 2.3) if lot.random() < .6 else lot.uniform(-.4, .5)) - y, .4) if i == many - 1 else (y1 - y0) / many * lot.uniform(.7, 1.25)
            a, b, d = half * lot.uniform(1.0, 1.12), half * lot.uniform(1.0, 1.12), lot.uniform(.05, .08) if i < many - 1 else .20  # they were cut to one line and still stand on it
            wa, wb = (lot.uniform(.10, .42) * min(half, 1) if lot.random() < .55 else .03 for _ in "ab")  # only their corners are eaten
            self.wear((self.stone[0], _mix(_tint(self.stone[1], lot.uniform(.84, 1.04)), self.rough[1], lot.uniform(.0, .22)), self.stone[2]))
            self.block([tuple(c - t * a + inn * wa * .7), tuple(c - t * (a - wa) - inn * d), tuple(c + t * (b - wb) - inn * d), tuple(c + t * b + inn * wb * .7), tuple(c + t * b + inn * .5), tuple(c - t * a + inn * .5)], y, y + h, under=True)
            y += h

    def string(self, k: int, s: float, y: float) -> None:
        a, b, L, d, nn = self._frame(k, s)
        path = [tuple(a), tuple(b)] if np.array([-d[1], d[0]]) @ nn < 0 else [tuple(b), tuple(a)]
        path = path[::-1]
        o.moulding(self.M, path, [(0, y), (.12, y + .05), (.14, y + .3), (.36, y + .42), (.4, y + .62), (0, y + .72)], kind=BLANK, ends=False)

    def rows(self, k: int, s0: float, s1: float, y0: float, y1: float, many: int) -> None:
        """Rows of seats falling inward."""
        w = {BLANK: self.pale, TRIM: self.pale}
        self.M.wear = w
        for i in range(many):
            a, b = s0 + (s1 - s0) * i / many, s0 + (s1 - s0) * (i + 1) / many
            y, z = y0 + (y1 - y0) * i / many, y0 + (y1 - y0) * (i + 1) / many
            p = [self.q(k, a), self.q(k + 1, a), self.q(k + 1, b), self.q(k, b)]
            self.quad([(v[0], y, v[1]) for v in p], (p[0][0], y - 9, p[0][1]))
            self.quad([(p[3][0], z, p[3][1]), (p[2][0], z, p[2][1]), (p[2][0], y, p[2][1]), (p[3][0], y, p[3][1])], tuple((self.q(k, a - 1)[0], y, self.q(k, a - 1)[1])))

    def fin(self, k: int, a: float, b: float, ya: float, yb: float, wide: float, y0: float, worn) -> None:
        """A wall along the line of pier k, from a in to b, its broken top a few steps down."""
        p, q = self.q(k, a), self.q(k, b)
        d = (q - p) / max(math.hypot(*(q - p)), 1e-6)
        t = np.array([-d[1], d[0]]) * wide / 2
        long = math.hypot(*(q - p))
        m, lot = max(int(round(long / 1.5)), 3), np.random.default_rng(1500 + k * 13 + int(a * 10))
        for i in range(m):
            u, v = p + (q - p) * i / m, p + (q - p) * (i + 1) / m
            low = float(np.interp(i / m * (len(worn) - 1), range(len(worn)), worn)) * 1.9 * (1 if i > m * .2 else .3) + (lot.uniform(.1, .4) if lot.random() < .6 else 0)
            h0, h1 = (max(ya + (yb - ya) * (i + e) / m - low, y0 + .3) for e in (.25, .75))  # each length nearly level: it wears down in steps, course by course
            tilt = lot.uniform(-.08, .08)
            self.block([tuple(u - t), tuple(v - t), tuple(v + t), tuple(u + t)], y0, max(h0, h1), [h0 + tilt, h1 + tilt, h1 - tilt, h0 - tilt])

    def cellars(self, deep: float) -> None:
        """Walls under the sand, laid bare: three curved ones round its edge, three straight ones to each side of a passage down the middle."""
        M, rng = self.M, np.random.default_rng(5)
        M.wear = {BLANK: self.core, TRIM: self.core}
        def broken(m, least=.35, most=1.6):  # heights along a wall: worn in long dips, chipped here and there
            v = np.convolve(rng.random(m + 8), np.ones(5) / 5, "same")[4:-3]
            v = np.clip((v - .3) / .4, 0, 1) ** 2
            return -(least + most * v)
        def worn(plan, h0, h1):  # a length of wall in pieces of a metre, each broken off at its own course, the one or the other of its faces lower
            a, b, c, d = (np.array(v, float) for v in plan)
            many = max(int(round(math.hypot(*(b - a)) / 1.3)), 1)
            for i in range(many):
                u, v, e = i / many, (i + 1) / many, h0 + (h1 - h0) * (i + .5) / many
                e = min(e + (rng.uniform(-.42, -.08) if rng.random() < .55 else rng.uniform(-.05, .16)), -.1)
                l, m = rng.uniform(-.10, .06, 2)
                self.block([tuple(a + (b - a) * u), tuple(a + (b - a) * v), tuple(d + (c - d) * v), tuple(d + (c - d) * u)], -deep, 0, [e + l, e + l * .4, e + m, e + m * .4])
        for ring, w in ((.93, 1.0), (.85, .9)):
            m = 60
            g, h = np.linspace(0, o.TAU, m + 1), broken(m)
            h[-1] = h[0]
            for i in range(m):
                if i % 15 == 7:
                    continue
                f = [(self.at + np.array([(self.c * ring - e) * math.cos(t), (self.d * ring - e) * math.sin(t)])) for t, e in ((g[i], 0), (g[i + 1], 0), (g[i + 1], w), (g[i], w))]
                worn(f, h[i], h[i + 1])
        for z, w in ((1.9, .9), (4.7, .95), (7.4, .95), (10.4, 1.0), (13.2, 1.0)):
            if z + 1 > self.d * .8:
                break
            half = self.c * .84 * math.sqrt(max(1 - ((z + 1) / (self.d * .85)) ** 2, 0)) - .6
            many = max(int(2 * half / 3.2), 1)
            for e in (-1, 1):
                h, gap = broken(many), rng.integers(3, 7)
                for i in range(many):
                    x0, x1 = -half + 2 * half * i / many, -half + 2 * half * (i + 1) / many - (1.1 if i % gap == 2 else 0)
                    worn([self.at + np.array(v) for v in ((x0, e * z), (x1, e * z), (x1, e * (z + w)), (x0, e * (z + w)))], h[i], h[i + 1])


def _rgb(c: str) -> np.ndarray:
    return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], float)


def _hex(v) -> str:
    return "#" + "".join(f"{int(np.clip(round(q), 0, 255)):02x}" for q in v)


def _tint(c: str, k: float, warm: float = 0.0) -> str:
    return _hex(_rgb(c) * k * np.array([1 + warm, 1, 1 - warm]))


def _mix(a: str, b: str, k: float) -> str:
    return _hex(_rgb(a) * (1 - k) + _rgb(b) * k)


def build(M: K.Kit, p: dict) -> None:
    Arena(M, p).build()


def pit(p: dict) -> tuple[list, float] | None:
    """The ground that has to go: the outline of the sand and how deep under it the cellars' floor lies."""
    deep = float(p.get("cellars", 0))
    if not deep:
        return None
    (c, d), at = (float(v) / 2 for v in p["arena"]), p.get("at", (0, 0))
    return [(at[0] + (c + .2) * math.cos(t), at[1] + (d + .2) * math.sin(t)) for t in np.linspace(0, o.TAU, 73)[:-1]], deep

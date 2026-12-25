"""Pyramids of cut stone as they stand today: Giza's and their queens', Dahshur's, any other whose builders laid level courses. A word of a place file (things.py).

What a visitor sees is not the smooth outside but the core behind it: courses a man's waist to his shoulder high, whose blocks were never meant to be looked at. No two lie
in one line, here and there one has gone and left a dark hole, the arrises are bitten off, and the stones that fell lie in a bank round the foot. Where the outside is still
there, as round Khafre's top, it lies as a smooth sheet over the steps and ends in a torn edge. How long and high it was, how high it is now and where its casing holds is
told; which block is missing is made up.
"""

from __future__ import annotations

import math

import numpy as np

from . import kit as K
from .buildings import BLANK

CODE = -6e4  # in `foot` less this: how many courses up, so that the page draws a stone's joints where the course begins and ends (bridges.ts)


def words(number, several, among, colour, size) -> dict:
    """What it must say, and what else it may."""
    from .earth import No

    def cased(v):
        if not isinstance(v, list) or not 1 <= len(v) <= 4 or not all(isinstance(q, dict) and {"from", "to"} <= set(q) <= {"from", "to", "colour", "proud", "torn", "rough"} for q in v):
            raise No('is a list of 1 to 4 bands {"from": metres up, "to": metres up}, and if you like "colour", "proud", "torn" and "rough"')
        must = {"from": number(0, 200), "to": number(0, 200), "colour": colour, "proud": number(.1, 4), "torn": number(0, 20), "rough": number(0, 1)}
        return [{k: must[k](q[k]) for k in q} for q in v]

    def gashed(v):
        must = {"side": among("front", "right", "back", "left"), "at": number(-150, 150), "foot": number(0, 200), "wide": size(60), "tall": size(120), "deep": number(.5, 12)}
        if not isinstance(v, dict) or not set(v) <= set(must) or not {"side", "wide", "tall"} <= set(v):
            raise No('is a hole {"side": front, right, back or left, "at": metres right of its middle, "foot", "wide", "tall", "deep"}')
        return {k: must[k](v[k]) for k in v}

    return {"pyramid": ({"size": several(size(400), size(400)), "tall": size(250)},
                        {"at": several(number(-400, 400), number(-60, 850), number(-400, 400)), "now": size(250), "course": several(number(.2, 4), number(.2, 4)), "casing": cased, "gash": gashed,
                         "rough": number(0, 3), "rubble": number(0, 1), "steps": number(0, 12, True), "which": number(0, 99, True)})}


def _bites(rng, n, rough):
    """How far each block lies out of line: most a hand's breadth, a few not there at all."""
    d = np.clip(rng.normal(0, .17, n), -.4, .4) * rough
    lost = rng.random(n)
    return np.where(lost < .05 * rough, d - rng.uniform(.5, 1.1, n), np.where(lost > 1 - .03 * rough, d + .25, d))


def heights(H: float, now: float, foot: float, later: float, rng) -> np.ndarray:
    """Where each course begins: the lowest are the highest, then they wander about their mean as the quarry's beds did (Petrie measured Khufu's 203 from 1.49 m down to .5)."""
    y, i = [0.0], 0
    while y[-1] < now - .3 * later:
        at = foot + (later - foot) * min(i / 9, 1)
        y.append(y[-1] + at * (1 + .16 * math.sin(i * .37) * math.sin(i * .113 + 1) + rng.uniform(-.09, .09)))
        i += 1
    return np.array(y)


def build(M, p: dict) -> tuple[float, float]:
    """Into the kit, in the axes of the thing; and the spot a `turn` goes round."""
    (a, b), H = (float(v) for v in p["size"]), float(p["tall"])
    now, rough, seed = min(float(p.get("now", H)), H), float(p.get("rough", 1)), int(p.get("which", 0))
    ox, oy, oz = (float(v) for v in p.get("at", (0, 0, 0)))
    rng = np.random.default_rng(1000 + seed)
    foot, later = p.get("course", (min(1.4, H / 9), min(.75, H / 14)))
    Y = heights(H, now, float(foot), float(later), rng)
    n = len(Y) - 1
    stuff, tone, _ = M.wear[BLANK]
    bands, gash, steps = p.get("casing", []), p.get("gash"), int(p.get("steps", 0))
    # what may be spent on it: long runs of blocks high up, where nobody can tell one from the next, and short ones at the foot
    around = 2 * (a + b) * (1 - Y[:-1] / H)
    want = np.clip(2.6 + Y[:-1] * .16, 0, 16)
    scale = max(1.0, float((around / want).sum()) * 7.2 / 50_000)
    want = want * scale

    P, N, U, C, G, F, T = [], [], [], [], [], [], []

    def quad(q, normal, uv, colour, size, level):
        k = len(P)
        P.extend(q); N.extend([normal] * 4); U.extend(uv); C.extend([colour] * 4); G.extend([size] * 4); F.extend(level)
        e = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0]))
        T.extend([(k, k + 1, k + 2), (k, k + 2, k + 3)] if float(e @ np.asarray(normal)) >= 0 else [(k, k + 2, k + 1), (k, k + 3, k + 2)])

    def swell(s, u, y):  # the face as a whole is not flat either: whole patches of it have come away
        return .55 * rough * (math.sin(u * .071 + 2.1 * s + seed) * math.sin(y * .093 + s) + .6 * math.sin(u * .19 + y * .13 + 4 * s))

    def half(i, long):  # how far out the course's edge lies; `steps` draws it in in a few great stages instead (Djoser's)
        y = Y[min(i, n)]
        if steps:
            low = math.floor(y / now * steps) / steps * now
            return max(long / 2 * (1 - low * .96 / H) - .27 * (y - low), 0)  # their sides lean in, about fifteen degrees from upright
        return long / 2 * (1 - y / H)

    names = {"front": 0, "right": 1, "back": 2, "left": 3}
    for s in range(4):
        long, across = (a, b) if s % 2 == 0 else (b, a)
        out = [(0, 1), (1, 0), (0, -1), (-1, 0)][s]
        way = (out[1], -out[0])  # to the right of whoever looks at this side
        def put(u, y, d):
            return (ox + way[0] * u + out[0] * d, oy + y, oz + way[1] * u + out[1] * d)
        for i in range(n):
            y0, y1, h = Y[i], Y[i + 1], Y[i + 1] - Y[i]
            w, far, w1, far1 = half(i, long), half(i, across), half(i + 1, long), half(i + 1, across)
            if w < .3:
                continue
            m = max(2, int(round(2 * w / want[i])))
            cut = np.linspace(-w, w, m + 1)
            cut[1:-1] += rng.uniform(-.32, .32, m - 1) * 2 * w / m
            few = np.minimum(4.5 / np.diff(cut), 1)  # (one stone can be low or gone, not a row of ten)
            d = _bites(rng, m, rough) * few + [swell(s, u, y0) for u in (cut[:-1] + cut[1:]) / 2]
            d = np.minimum(d, .5)
            high = np.where(rng.random(m) < .16 * rough * few ** 2, h * rng.uniform(.62, .92, m), h)  # a worn or a lower stone here and there
            if now < H - 1 and i > n - 7:  # its top is a ruin
                high = high * rng.uniform(.35, 1.0, m) if i > n - 3 else high
            sort = np.full(m, -1)
            for j in range(m):
                u = (cut[j] + cut[j + 1]) / 2
                for k, c in enumerate(bands):
                    torn = float(c.get("torn", 3)) * (.55 * math.sin(u * .17 + 1.7 * s + k) + .45 * math.sin(u * .53 + s) + rng.uniform(-.25, .25))
                    if c["from"] + (torn if c["from"] > 0 else -1) <= y0 and y1 <= c["to"] + (torn if c["to"] < now - 1 else 9):
                        sort[j] = k
                        d[j] = float(c.get("proud", 1.1)) + (d[j] * .5 * float(c.get("rough", 0)))
                        high[j] = h
                if gash and names[gash["side"]] == s:
                    mid, low = float(gash.get("at", 0)), float(gash.get("foot", 0))
                    q = max(abs(u - mid) / (float(gash["wide"]) / 2), abs((y0 + y1) / 2 - low - gash["tall"] / 2) / (gash["tall"] / 2))
                    if q < 1:
                        d[j], sort[j] = -float(gash.get("deep", 3)) * min(1, (1 - q) * 3 + .35), -1
            # the arris: both sides must agree on it, so its blocks keep the line, less what is bitten off both alike
            bite = [np.random.default_rng(7 * i + 131 * ((s + e) % 4) + seed).random() for e in (0, 1)]
            ends = [-(1.0 * rough * q ** 3) for q in bite]
            for j, e in ((0, 0), (m - 1, 1)):
                d[j] = d[j] if sort[j] >= 0 else ends[e]
            for j in range(m):
                u0, u1, k, D = cut[j], cut[j + 1], sort[j], d[j]
                if j == 0:
                    u0 = -w - D
                if j == m - 1:
                    u1 = w + D
                col = tone if k < 0 else bands[k].get("colour", tone)
                top = y0 + high[j]
                lie = lambda u: u + 31.7 * s
                if k >= 0 and not bands[k].get("rough"):  # a smooth face that leans as the pyramid does
                    x0, x1 = far + D, far1 + D
                    lean = math.atan2(x0 - x1, h)
                    v0, v1 = (u0, u0 + (w - w1) if j == 0 else u0), (u1, u1 - (w - w1) if j == m - 1 else u1)
                    quad([put(v0[0], y0, x0), put(v1[0], y0, x0), put(v1[1], y1, x1), put(v0[1], y1, x1)],
                         (out[0] * math.cos(lean), math.sin(lean), out[1] * math.cos(lean)), [(lie(v0[0]), y0), (lie(v1[0]), y0), (lie(v1[1]), y1), (lie(v0[1]), y1)], col, h, [CODE - i, CODE - i, CODE - i - .999, CODE - i - .999])
                    quad([put(u0, y0, x0), put(u1, y0, x0), put(u1, y0, far - 1.0), put(u0, y0, far - 1.0)], (0, -1, 0), [(0, 0)] * 4, col, h, [CODE - i] * 4)
                    quad([put(v0[1], y1, x1), put(v1[1], y1, x1), put(v1[1], y1, far1 - 1.0), put(v0[1], y1, far1 - 1.0)], (0, 1, 0), [(0, 0)] * 4, col, h, [CODE - i] * 4)
                    back = far - 1.2
                    for u, q in ((v0, -1), (v1, 1)):
                        quad([put(u[0], y0, x0), put(u[0], y0, back), put(u[1], y1, back), put(u[1], y1, x1)], (way[0] * q, 0, way[1] * q), [(x0, y0), (back, y0), (back, y1), (x1, y1)], col, h, [CODE - i, CODE - i, CODE - i - .999, CODE - i - .999])
                    continue
                x = far + D
                part = high[j] / h * .999
                under = y0 - .42 * (Y[i] - Y[i - 1]) if i else y0  # it goes on down behind the course below, whose stones may be low
                quad([put(u0, under, x), put(u1, under, x), put(u1, top, x), put(u0, top, x)], (out[0], 0, out[1]), [(lie(u0), under), (lie(u1), under), (lie(u1), top), (lie(u0), top)], col, h, [CODE - i - (under - y0) / h] * 2 + [CODE - i - part] * 2)
                back = min(far1, x) - 1.9 * max(1, rough) - (0 if i < n - 1 else far1)
                quad([put(u0, top, x), put(u1, top, x), put(u1 if j < m - 1 else u1 - (x - back), top, back), put(u0 if j else u0 + (x - back), top, back)], (0, 1, 0), [(0, 0)] * 4, col, h, [CODE - i] * 4)
                for q, e in ((j - 1, -1), (j + 1, 1)):  # the cheek of a block that stands out beside its neighbour
                    if 0 <= q < m and ((sort[q] < 0 or bands[sort[q]].get("rough")) and d[q] < D - .06 or high[q] < high[j] - .05):
                        u, low, deep = u0 if e < 0 else u1, y0 if d[q] < D - .06 else y0 + high[q], far + d[q] if high[q] >= high[j] - .05 else back
                        quad([put(u, low, x), put(u, low, deep), put(u, top, deep), put(u, top, x)], (way[0] * e, 0, way[1] * e), [(x, low), (deep, low), (deep, top), (x, top)], col, h, [CODE - i - (low - y0) / h] * 2 + [CODE - i - part] * 2)
    if (much := float(p.get("rubble", 0))) > 0:
        _fallen(rng, a, b, much, quad, tone, (ox, oy, oz))
    into(M, P, N, U, C, G, F, T)
    return ox, oz


def into(M, P: list, N: list, U: list, C: list, G: list, F: list, T: list, stuff=K.LICHEN) -> None:
    """Corners, normals, metres along and up, colours, how high a course is, which course and the triangles of a heap of stone, into the kit."""
    first = len(M.P)
    M.P += [tuple(map(float, q)) for q in P]
    M.N += [tuple(map(float, q)) for q in N]
    M.U += [tuple(map(float, q)) for q in U]
    M.S += list(stuff) if isinstance(stuff, list) else [stuff] * len(P)
    M.C += C
    M.G += [min(float(g), 5.0) for g in G]
    M.F += [float(f) for f in F]
    M.K += [BLANK] * len(P)
    M.R += [0] * len(P)
    M.T += [tuple(int(v) + first for v in t) for t in T]


def _fallen(rng, a, b, much, quad, tone, at):
    """What came down lies in a bank against the foot: blocks at every angle, the great ones farthest out."""
    for _ in range(int(230 * much * min(2 * (a + b) / 420, 1.6))):
        s, u = rng.integers(4), rng.uniform(-1, 1)
        long, across = (a, b) if s % 2 == 0 else (b, a)
        thick = .5 + .5 * math.sin(u * 5.1 + s * 2.3)  # here a heap, there hardly any
        if rng.random() > .25 + .75 * thick:
            continue
        r = rng.random()
        d, size = 1.0 + 9 * r * r * (.4 + thick), rng.uniform(.35, 1.0) * (.8 + .7 * thick)
        out = [(0, 1), (1, 0), (0, -1), (-1, 0)][s]
        way = (out[1], -out[0])
        cx, cz = (way[k] * u * (long / 2 + 3) + out[k] * (across / 2 + d) for k in (0, 1))
        y = max(0, (2.4 * thick * (1 - r)) - .2) + size * .28
        q = rng.normal(size=4)
        w, x, yy, z = q / np.linalg.norm(q) if r < .6 else (1, .1 * q[1], q[2], .1 * q[3]) / np.linalg.norm((1, .1 * q[1], q[2], .1 * q[3]))
        R = np.array([[1 - 2 * (yy * yy + z * z), 2 * (x * yy - z * w), 2 * (x * z + yy * w)], [2 * (x * yy + z * w), 1 - 2 * (x * x + z * z), 2 * (yy * z - x * w)], [2 * (x * z - yy * w), 2 * (yy * z + x * w), 1 - 2 * (x * x + yy * yy)]])
        e = size * rng.uniform(.45, .85, 3) * (1, .8, .7)
        corner = {}
        for i in (-1, 1):
            for j in (-1, 1):
                for k in (-1, 1):
                    corner[i, j, k] = tuple(R @ (np.array([i, j, k]) * e * rng.uniform(.72, 1.0, 3)) + (at[0] + cx, at[1] + y, at[2] + cz))
        for k in range(3):
            for g in (-1, 1):
                f = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
                pts = [corner[tuple(np.insert(v, k, g))] for v in f]
                n = R[:, k] * g
                quad(pts, tuple(n), [(v[0] * e[0] + 9 * u, v[1] * e[1]) for v in f], tone, 5.1, [CODE - 300] * 4)

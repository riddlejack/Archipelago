"""Greek and Roman theatres: a fan of stone seats round a level floor, laid up a hillside or on vaults, cut in wedges by stairs.

    {"is": "theatre", "of": "marble", "colour": "#d8d0c0", "at": [0, 0, 0], "inner": 9.5, "rows": 33, "rise": 0.42, "deep": 0.75, "sweep": 180, "wedges": [5, 10], "walk": 20, "wall": 2.4, "ruined": 0.1}

`at` is the middle of the floor and its height; the seats look to the front. `inner`: from there to the first row; `walk`: after how many rows a way runs round, and the wedges above it
are the second number; `sweep` 180 for a Roman one, up to 220 for a Greek one; `wall`: how high the wall round the back stands over the last row; `ruined` from 0 to 1: how much
of the seats is gone, most of all from the edges and the upper rows, so that the slope they lay on shows.
"""

from __future__ import annotations

import math

import numpy as np

EARTH = "#8d8168"
UP = (0, 1, 0)


def words(number, several, among, colour, size) -> dict:
    return {"theatre": ({"inner": number(2, 40), "rows": number(3, 90, True)},
                        {"at": several(number(-200, 200), number(-100, 100), number(-200, 200)), "rise": number(.2, .8), "deep": number(.4, 1.4), "sweep": number(90, 240), "wedges": several(number(1, 24, True), number(1, 48, True)),
                         "walk": number(0, 90, True), "wall": number(0, 12), "foot": number(0, 30), "floor": colour, "ruined": number(0, 1), "worn": number(0, 3), "new": number(0, 1), "which": number(0, 9999, True)})}


def build(M, p: dict) -> tuple[float, float]:
    from .buildings import BLANK
    from .hellas import Stones
    S = Stones(M.wear[BLANK][1], int(p.get("which", 0)), float(p.get("worn", 1)), float(p.get("new", .06)))
    X, Y, Z = (float(v) for v in p.get("at", (0, 0, 0)))
    inner, rows, rise, deep, gone = float(p["inner"]), int(p["rows"]), float(p.get("rise", .4)), float(p.get("deep", .72)), float(p.get("ruined", 0))
    half, walk = math.radians(float(p.get("sweep", 180))) / 2, int(p.get("walk", 0))
    few, many = p.get("wedges", (6, 12))
    rng = np.random.default_rng(700 + int(p.get("which", 0)))
    bays = rng.uniform(0, 2 * math.pi, 6)
    at = lambda r, t, y: (X + r * math.sin(t), Y + y, Z - r * math.cos(t))  # t from the middle of the back, to the right

    def lost(k, t) -> bool:
        """The stones near the ends and high up were the first to be carried off, whole stretches at a time."""
        if gone <= 0:
            return False
        patch = .5 + .22 * math.sin(3 * t + bays[0] + .21 * k) + .18 * math.sin(7.3 * t + bays[1] - .33 * k) + .12 * math.sin(15 * t + bays[2] + .9 * k)
        return patch + .5 * (abs(t) / half) ** 3 + .75 * k / rows + rng.normal(0, .10) > 1.95 - 1.55 * gone

    def face(q, uv, levels, tone, tall, to):
        """One face of a stone, seen from the side that `to` points to."""
        if np.dot(np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0])), to) < 0:
            q, uv, levels = q[::-1], uv[::-1], levels[::-1]
        S.face(q, uv, levels, tone, tall)

    def flat(r0, r1, a, b, y0, y1, code, tone, tall):
        """What one treads on, from the radius r0 to r1 and between two bearings; its height at either"""
        face([at(r0, a, y0), at(r0, b, y1), at(r1, b, y1), at(r1, a, y0)], [(0, 0)] * 4, [code - .5] * 4, tone, tall, UP)

    def riser(R, a, b, low, high, code, tone, tall, out):
        """An upright face at the radius R: towards the floor, or with `out` away from it"""
        w, m = R * (b - a), (a + b) / 2
        face([at(R, a, low), at(R, b, low), at(R, b, high), at(R, a, high)], [(0, 0), (w, 0), (w, high - low), (0, high - low)], [code, code, code - .999, code - .999], tone, tall, (out * math.sin(m), 0, -out * math.cos(m)))

    def side(r0, r1, s, low, y0, y1, code, tone, tall, t=None, to=None):
        t, to = s * half if t is None else t, to or s
        face([at(r0, t, low), at(r1, t, low), at(r1, t, y1), at(r0, t, y0)], [(r0, low), (r1, low), (r1, y1), (r0, y0)], [code - .5] * 4, tone, tall, (to * math.cos(t), 0, to * math.sin(t)))

    r, y = inner, 0.0
    ways = []
    for k in range(rows):
        if walk and k == walk:  # the way round, and the low wall behind it
            n = max(8, round(2 * half * r / 1.6))
            T = np.linspace(-half, half, n + 1)
            for a, b in zip(T, T[1:]):
                code, tone = S.next()
                flat(r, r + 1.7, a, b, y, y, code, tone, .9)
            r += 1.7
        above = walk and k >= walk
        wedges = many if above else few
        stairs = np.linspace(-half, half, int(wedges) + 1)
        high = rise * (2.2 if walk and k == walk else 1)
        n = max(6, round(2 * half * r / 1.25))
        T = np.linspace(-half, half, n + 1)
        T[1:-1] += rng.uniform(-.12, .12, n - 1) * (T[1] - T[0])
        for a, b in zip(T, T[1:]):
            code, tone = S.next()
            if lost(k, (a + b) / 2):
                face([at(r, a, y - .02), at(r + deep, a, y + high - .02), at(r + deep, b, y + high - .02), at(r, b, y - .02)], [(0, 0)] * 4, [code - .5] * 4, EARTH, .9, UP)
                continue
            j = rng.normal(0, .010 * S.worn, 4).clip(-.03, .03)
            out = rng.normal(0, .008 * S.worn)
            t0, t1 = y + high + j[0], y + high + j[1]
            nose = r + out - .03
            riser(nose, a, b, y - .06, min(t0, t1), code, tone, high, -1)
            flat(nose, r + deep + .05, a, b, t0, t1, code, tone, high)
        for t in stairs:  # two steps to a seat
            if lost(k, t) or (walk and k == walk):
                continue
            t = min(max(t, -half + .36 / r), half - .36 / r)
            wide, code, tone = .36 / r, *S.next()
            d, h = deep * .5, y + high * .5
            riser(r - .03 - d, t - wide, t + wide, y - .02, h, code, tone, high, -1)
            flat(r - .03 - d, r - .02, t - wide, t + wide, h, h, code, tone, high)
            for q in (-1, 1):
                side(r - .03 - d, r - .02, q, y - .02, h, h, code, tone, high, t + q * wide, q)
        ways.append((r, y, high))
        r, y = r + deep, y + high
    # the ends of the fan, down to the floor and below it
    foot = float(p.get("foot", 1.0))
    for (r0, y0, h), r1 in zip(ways, [w[0] for w in ways[1:]] + [r]):
        for q in (-1, 1):
            side(r0, r1, q, -foot, y0 + h, y0 + h, *S.next(), 3.0)
    # the wall round the back
    if "wall" in p or foot > 1:
        top, thick = y + float(p.get("wall", 0)), 1.1
        n = max(8, round(2 * half * r / 1.5))
        course = .5
        levels = np.arange(-foot, top - .05, course)
        for i, h in enumerate(levels):
            T = np.linspace(-half, half, n + 1) + (.5 * (i % 2) - .25) * 2 * half / n
            T[0], T[-1] = -half, half
            h1 = min(h + course, top)
            for a, b in zip(T, T[1:]):
                code, tone = S.next()
                riser(r + thick, a, b, h, h1, code, tone, course, 1)
                if h1 > y:
                    riser(r, a, b, h, h1, code, tone, course, -1)
                if i == len(levels) - 1:
                    flat(r, r + thick, a, b, top, top, code, tone, course)
        for q in (-1, 1):
            side(r, r + thick, q, -foot, top, top, *S.next(), 3.0)
    # the floor, where the chorus danced
    n = 40
    T = np.linspace(-math.pi, math.pi, n + 1)
    code, tone = S.next()
    tone = p.get("floor", tone)
    for a, b in zip(T, T[1:]):
        q = [at(0, 0, .03), at(inner + .1, a, .03), at(inner + .1, b, .03)]
        face(q, [(v[0], v[2]) for v in q], [code - .5] * 3, tone, 3.1, UP)
    S.into(M)
    return X, Z
